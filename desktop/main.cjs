'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Menu, ipcMain, protocol, shell } = require('electron');

const APP_SCHEME = 'app';
const APP_HOST = 'pmax';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

// Privileged standard/secure scheme keeps IndexedDB persistent across launches
// and runs the entire app 100% offline with zero open TCP ports.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      allowServiceWorkers: false,
    },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webm': 'video/webm',
};

let mainWindow = null;
let autoUpdater = null;
let updateDownloaded = false;
let lastUpdateState = 'idle';

function getDistRoot() {
  const packagedDist = path.join(__dirname, 'app-dist');
  if (fs.existsSync(packagedDist)) {
    return path.resolve(packagedDist);
  }
  return path.resolve(__dirname, '..', 'dist');
}

function getBuildInfo() {
  const infoPath = path.join(__dirname, 'build-info.json');
  try {
    return JSON.parse(fs.readFileSync(infoPath, 'utf8'));
  } catch {
    return {
      version: app.getVersion(),
      buildId: 'desktop',
      buildTime: new Date().toISOString(),
    };
  }
}

function sendUpdateEvent(status, payload = {}) {
  lastUpdateState = status;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pmax:update-status', { status, ...payload });
  }
}

function setupAppProtocol() {
  const distRoot = getDistRoot();

  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const reqUrl = new URL(request.url);
      let relPath = decodeURIComponent(reqUrl.pathname || '/');
      if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
      }

      const candidate = path.resolve(distRoot, `.${relPath}`);
      const isInsideDist =
        candidate === distRoot || candidate.startsWith(distRoot + path.sep);

      if (!isInsideDist) {
        return new Response('Forbidden', { status: 403 });
      }

      let filePath = candidate;
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // SPA fallback so deep links like /?tab=playlists work offline
        if (!path.extname(relPath)) {
          filePath = path.join(distRoot, 'index.html');
        } else {
          return new Response('Not found', { status: 404 });
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.promises.readFile(filePath);

      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
        },
      });
    } catch {
      return new Response('Internal error', { status: 500 });
    }
  });
}

function setupAutoUpdater() {
  if (!app.isPackaged) {
    return;
  }

  try {
    // Loaded dynamically so dev/unpacked launches stay resilient
    autoUpdater = require('electron-updater').autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      sendUpdateEvent('checking');
    });

    autoUpdater.on('update-available', (info) => {
      sendUpdateEvent('downloading', { version: info?.version });
    });

    autoUpdater.on('update-not-available', () => {
      sendUpdateEvent('updated');
    });

    autoUpdater.on('update-downloaded', (info) => {
      updateDownloaded = true;
      sendUpdateEvent('available', { version: info?.version });
    });

    autoUpdater.on('error', () => {
      // Silently ignore errors while offline so offline playback is uninterrupted
      sendUpdateEvent('idle');
    });

    const triggerSilentCheck = () => {
      autoUpdater.checkForUpdates().catch(() => {
        sendUpdateEvent('idle');
      });
    };

    setTimeout(triggerSilentCheck, 4000);
    setInterval(triggerSilentCheck, 4 * 60 * 60 * 1000);
  } catch {
    autoUpdater = null;
  }
}

function createWindow() {
  const iconPath =
    process.platform === 'win32'
      ? path.join(__dirname, 'assets', 'icon.ico')
      : path.join(__dirname, 'assets', 'icon.png');

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 600,
    title: 'P-max - Music Play',
    backgroundColor: '#0B0C0E',
    autoHideMenuBar: true,
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // Open external links in the system browser instead of inside the player window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(url);
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(APP_ORIGIN)) {
      event.preventDefault();
      try {
        const parsed = new URL(url);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          void shell.openExternal(url);
        }
      } catch {
        // ignore
      }
    }
  });

  void mainWindow.loadURL(`${APP_ORIGIN}/`);
}

function registerIpcHandlers() {
  const buildInfo = getBuildInfo();

  ipcMain.handle('pmax:get-info', () => ({
    version: app.getVersion(),
    buildId: buildInfo.buildId,
    buildTime: buildInfo.buildTime,
    platform: process.platform,
    updateState: lastUpdateState,
    updateDownloaded,
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('pmax:check-updates', async () => {
    if (!autoUpdater || !app.isPackaged) {
      return { status: 'updated', available: false };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      const hasUpdate = Boolean(
        updateDownloaded ||
          (result?.updateInfo?.version && result.updateInfo.version !== app.getVersion())
      );
      return {
        status: updateDownloaded ? 'available' : hasUpdate ? 'downloading' : 'updated',
        available: hasUpdate,
        version: result?.updateInfo?.version,
      };
    } catch {
      return { status: 'idle', available: false };
    }
  });

  ipcMain.handle('pmax:install-update', () => {
    if (autoUpdater && updateDownloaded) {
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
    return false;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    setupAppProtocol();
    registerIpcHandlers();
    createWindow();
    setupAutoUpdater();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
