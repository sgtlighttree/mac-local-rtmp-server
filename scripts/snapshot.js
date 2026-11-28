// Dev-only: render the menubar panel offscreen to a PNG.
// Usage: electron scripts/snapshot.js <httpPort|mock> <out.png> [light|dark]
// "mock" serves sample /api/streams data, so no server or ffmpeg is needed.
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const [port = '8000', out = 'snapshot.png', theme = 'light'] = process.argv
  .slice(2)
  .filter(a => !a.endsWith('snapshot.js') && a !== '.');
const root = path.resolve(__dirname, '..');
const WIDTH = 400;

setTimeout(() => app.exit(1), 10000); // never hang
if (app.dock) app.dock.hide();

const MOCK = {
  live: {
    osmo: {
      publisher: {
        bytes: 48234567,
        video: { codec: 'H264', width: 1920, height: 1080, fps: 30 },
        audio: { codec: 'AAC', samplerate: 48000, channels: 2 }
      },
      subscribers: []
    },
    obs: {
      publisher: {
        bytes: 9876543,
        video: { codec: 'H264', width: 1280, height: 720, fps: 60 },
        audio: null
      },
      subscribers: []
    }
  }
};

function mockServer() {
  return new Promise(resolve => {
    const srv = http.createServer((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(MOCK));
    });
    // 8000 matches the real app's URLs in screenshots; any port if it's taken.
    srv.once('error', () => srv.listen(0, '127.0.0.1'));
    srv.once('listening', () => resolve(srv.address().port));
    srv.listen(8000, '127.0.0.1');
  });
}

app.whenReady().then(async () => {
  const httpPort = port === 'mock' ? await mockServer() : Number(port);
  nativeTheme.themeSource = theme;
  const win = new BrowserWindow({
    width: WIDTH,
    height: 300,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false }
  });

  ipcMain.handle('app-path', () => root);
  ipcMain.handle('copy', (_e, t) => require('electron').clipboard.writeText(t));
  ipcMain.handle('lan-ip', () => '192.168.1.10');
  ipcMain.on('app-ready', e => e.sender.send('port-ready', { port: httpPort, hls: true }));
  ipcMain.on('resize', (_e, h) =>
    win.setSize(WIDTH, Math.max(160, Math.min(560, Math.round(h))))
  );
  ipcMain.on('error', (_e, err) => console.error(err));

  // capturePage can't see the native vibrancy material; paint a stand-in.
  win.webContents.on('did-finish-load', () =>
    win.webContents.executeJavaScript(
      "document.documentElement.classList.add('no-vibrancy')"
    )
  );
  win.loadFile(path.join(root, 'assets/index.html'));

  setTimeout(async () => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(out, img.toPNG());
    app.exit(0);
  }, 3000);
});
