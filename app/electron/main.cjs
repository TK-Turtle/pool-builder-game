const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

function getSavePath() {
  return path.join(app.getPath('userData'), 'save_v1.json');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#090d16',
    title: 'LINK ARENA — 資源覇権の軍事コンサル',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

ipcMain.handle('platform:getInfo', () => ({
  runtime: 'electron',
  platform: process.platform,
  appVersion: app.getVersion(),
  userDataPath: app.getPath('userData'),
}));

ipcMain.handle('platform:save', (_event, payload) => {
  const savePath = getSavePath();
  fs.writeFileSync(savePath, JSON.stringify(payload, null, 2), 'utf8');
  return { ok: true, path: savePath };
});

ipcMain.handle('platform:load', () => {
  const savePath = getSavePath();
  if (!fs.existsSync(savePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(savePath, 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('platform:toggleFullscreen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  const next = !win.isFullScreen();
  win.setFullScreen(next);
  return next;
});

ipcMain.handle('platform:quit', () => {
  app.quit();
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
