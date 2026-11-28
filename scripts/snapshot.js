// Dev-only: render the menubar panel offscreen to a PNG.
// Usage: electron scripts/snapshot.js <httpPort> <out.png> [light|dark]
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');

const [port = '8000', out = 'snapshot.png', theme = 'light'] = process.argv
  .slice(2)
  .filter(a => !a.endsWith('snapshot.js') && a !== '.');
const root = path.resolve(__dirname, '..');
const WIDTH = 400;

setTimeout(() => app.exit(1), 10000); // never hang
if (app.dock) app.dock.hide();

app.whenReady().then(() => {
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
  ipcMain.handle('lan-ip', () => '192.168.1.10');
  ipcMain.on('app-ready', e => e.sender.send('port-ready', { port: Number(port), hls: true }));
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
