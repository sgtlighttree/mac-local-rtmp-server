const NodeMediaServer = require('node-media-server');
const getPort = require('get-port');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, ipcMain, clipboard } = require('electron');
const { menubar: Menubar } = require('menubar');

require('electron-context-menu')();

const currentStreams = new Set();
const ASSET_PATH = path.join(app.getAppPath(), 'assets');

// A GUI app launched from Finder has no shell PATH, so probe known locations.
const FFMPEG_CANDIDATES = [
  '/opt/homebrew/bin/ffmpeg', // Homebrew, Apple Silicon
  '/usr/local/bin/ffmpeg', // Homebrew, Intel / manual installs
  '/opt/local/bin/ffmpeg' // MacPorts
];
const ffmpegPath = FFMPEG_CANDIDATES.find(p => fs.existsSync(p));

const menubar = Menubar({
  dir: ASSET_PATH,
  index: pathToFileURL(path.join(ASSET_PATH, 'index.html')).href,
  icon: path.join(ASSET_PATH, 'img/readyTemplate.png'),
  tooltip: 'Local RTMP Server',
  preloadWindow: true,
  browserWindow: {
    width: 400,
    height: 300,
    resizable: false,
    vibrancy: 'popover',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false
    }
  }
});

function changeMenubarState() {
  if (!menubar.tray) return; // publish can arrive before the tray exists
  menubar.tray.setImage(
    path.join(
      ASSET_PATH,
      currentStreams.size > 0 ? 'img/recording.png' : 'img/readyTemplate.png'
    )
  );
}

// The address other devices (phones, cameras) on the network should publish to.
// Prefers Wi-Fi/Ethernet (en*) and skips link-local and Tailscale/CGNAT ranges.
function lanIp() {
  const candidates = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/^169\.254\./.test(a.address)) continue;
      if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address)) continue;
      candidates.push({ name, address: a.address });
    }
  }
  candidates.sort((x, y) => /^en/.test(y.name) - /^en/.test(x.name) || x.name.localeCompare(y.name));
  return candidates.length ? candidates[0].address : '127.0.0.1';
}

const MIN_HEIGHT = 160;
const MAX_HEIGHT = 560;

ipcMain.handle('app-path', () => app.getAppPath());
ipcMain.handle('lan-ip', () => lanIp());
// Clipboard lives in main: the renderer's electron.clipboard is unavailable here.
ipcMain.handle('copy', (_event, text) => clipboard.writeText(String(text)));
ipcMain.on('resize', (_event, height) => {
  const win = menubar.window;
  if (!win) return;
  const h = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(height)));
  const [w, current] = win.getSize();
  if (h !== current) win.setSize(w, h);
});
ipcMain.on('quit', () => app.quit());
ipcMain.on('error', (_event, err) => console.error(err));

(async () => {
  // Prefer a stable port so pasted URLs survive relaunches.
  const port = await getPort({ port: [8000, 8001, 8002, 8080] });
  const mediaroot = path.join(app.getPath('userData'), 'media');
  fs.mkdirSync(mediaroot, { recursive: true });
  // Served at http://localhost:<port>/player.html?stream=live/<key>. Muted so
  // WebKit autoplays it (e.g. a browser input in a switcher).
  fs.copyFileSync(
    path.join(ASSET_PATH, 'player.html'),
    path.join(mediaroot, 'player.html')
  );

  const config = {
    rtmp: {
      port: 1935,
      chunk_size: 60000,
      gop_cache: true,
      ping: 60,
      ping_timeout: 30
    },
    http: {
      port,
      mediaroot,
      allow_origin: '*'
    }
  };

  if (ffmpegPath) {
    config.trans = {
      ffmpeg: ffmpegPath,
      tasks: [
        {
          app: 'live',
          ac: 'aac',
          hls: true,
          hlsFlags: '[hls_time=2:hls_list_size=3:hls_flags=delete_segments]'
        }
      ]
    };
  } else {
    console.warn('ffmpeg not found; HLS output disabled. RTMP still works.');
  }

  const nms = new NodeMediaServer(config);

  nms.on('prePublish', id => {
    currentStreams.add(id);
    changeMenubarState();
  });

  nms.on('donePublish', id => {
    currentStreams.delete(id);
    changeMenubarState();
  });

  menubar.on('ready', changeMenubarState);

  ipcMain.on('app-ready', event => {
    event.sender.send('port-ready', { port, hls: Boolean(ffmpegPath) });
  });

  try {
    nms.run();
  } catch (err) {
    // node-media-server 2.7.4 logs an undefined `version` at the end of
    // NodeTransServer.run(), after its publish hooks are registered. HLS still
    // works; only the unused relay/fission servers after it are skipped.
    if (!(err instanceof ReferenceError && /\bversion\b/.test(err.message))) {
      throw err;
    }
  }
})();
