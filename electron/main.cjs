const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Steam App ID (480 = Spacewar test ID; replace with your Steamworks AppID before shipping)
const STEAM_APP_ID = Number(process.env.STEAM_APP_ID || 480);

// Required flags for Steam Overlay compatibility with WebGL2 / Chromium
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('disable-direct-composition');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

let steamClient = null;
try {
  const steamworks = require('steamworks.js');
  steamClient = steamworks.init(STEAM_APP_ID);
  if (steamworks.electronEnableSteamOverlay) {
    steamworks.electronEnableSteamOverlay();
  }
  console.log('[Steam] Initialized for user:', steamClient.localplayer.getName());
} catch (err) {
  console.log('[Steam] Running in standalone desktop mode (steamworks.js not active):', err.message);
}

const getSavePath = () => path.join(app.getPath('userData'), 'hangzhou_vice_save.json');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    title: '杭城风云 VI：西湖霓虹 | Hangzhou Vice VI',
    backgroundColor: '#090d16',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('steam:info', () => {
  if (!steamClient) {
    return { active: false, playerName: '杭城车手', appId: STEAM_APP_ID };
  }
  return {
    active: true,
    playerName: steamClient.localplayer.getName(),
    steamId: String(steamClient.localplayer.getSteamId().steamId64),
    appId: STEAM_APP_ID,
  };
});

ipcMain.handle('steam:unlockAchievement', (_event, achievementId) => {
  if (steamClient) {
    try {
      steamClient.achievement.activate(achievementId);
      return true;
    } catch {
      return false;
    }
  }
  return false;
});

ipcMain.handle('steam:setRichPresence', (_event, key, value) => {
  if (steamClient && steamClient.localplayer.setRichPresence) {
    try {
      steamClient.localplayer.setRichPresence(key, value);
      return true;
    } catch {
      return false;
    }
  }
  return false;
});

ipcMain.handle('steam:cloudWrite', (_event, jsonText) => {
  if (steamClient && steamClient.cloud) {
    try {
      steamClient.cloud.writeFile('hangzhou_vice_save.json', jsonText);
      return true;
    } catch {}
  }
  try {
    fs.writeFileSync(getSavePath(), jsonText, 'utf-8');
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('steam:cloudRead', () => {
  if (steamClient && steamClient.cloud) {
    try {
      if (steamClient.cloud.fileExists('hangzhou_vice_save.json')) {
        return steamClient.cloud.readFile('hangzhou_vice_save.json');
      }
    } catch {}
  }
  try {
    if (fs.existsSync(getSavePath())) {
      return fs.readFileSync(getSavePath(), 'utf-8');
    }
  } catch {}
  return null;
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
