const NodeMediaServer = require('node-media-server');
const getPort = require('get-port');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, ipcMain } = require('electron');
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
    height: 280,
    transparent: true,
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

ipcMain.handle('app-path', () => app.getAppPath());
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
