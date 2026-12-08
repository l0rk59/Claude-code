// BeatCrew desktop (Windows, Linux, macOS): the web app in an Electron window.
const { app, BrowserWindow, ipcMain, dialog, shell, session, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const ALLOWED = new Set(['media', 'midi', 'midiSysex', 'clipboard-sanitized-write']);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: '#0b0d12',
    title: 'BeatCrew',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // the audio scheduler must keep running when the window is behind others
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(ALLOWED.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission));

  ipcMain.handle('save-file', async (e, name, data) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const ext = path.extname(String(name)).slice(1) || 'bin';
    let base;
    try {
      base = app.getPath('music');
    } catch {
      base = app.getPath('documents');
    }
    const r = await dialog.showSaveDialog(win, {
      defaultPath: path.join(base, path.basename(String(name))),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (r.canceled || !r.filePath) return null;
    await fs.writeFile(r.filePath, Buffer.from(data));
    return `enregistré : ${r.filePath}`;
  });

  // secrets (the Claude API key) are encrypted by the operating system (DPAPI on Windows,
  // Keychain on macOS, libsecret on Linux) and never written in clear
  const secretsFile = () => path.join(app.getPath('userData'), 'secrets.json');
  const readSecrets = async () => {
    try {
      return JSON.parse(await fs.readFile(secretsFile(), 'utf8'));
    } catch {
      return {};
    }
  };
  ipcMain.handle('secret-available', () => safeStorage.isEncryptionAvailable());
  ipcMain.handle('secret-get', async (_e, name) => {
    if (typeof name !== 'string' || !safeStorage.isEncryptionAvailable()) return null;
    const all = await readSecrets();
    if (typeof all[name] !== 'string') return null;
    try {
      return safeStorage.decryptString(Buffer.from(all[name], 'base64'));
    } catch {
      return null;
    }
  });
  ipcMain.handle('secret-set', async (_e, name, value) => {
    if (typeof name !== 'string' || typeof value !== 'string' || !safeStorage.isEncryptionAvailable()) return false;
    const all = await readSecrets();
    if (value) all[name] = safeStorage.encryptString(value).toString('base64');
    else delete all[name];
    await fs.writeFile(secretsFile(), JSON.stringify(all), { mode: 0o600 });
    return true;
  });

  ipcMain.handle('open-external', (_e, url) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) return shell.openExternal(url);
    return undefined;
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
