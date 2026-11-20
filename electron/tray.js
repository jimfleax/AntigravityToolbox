import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Tray, Menu, nativeImage, shell } from 'electron';
import { getAntigravityPaths } from '../server/src/config/paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Initializes the Linux / desktop system tray.
 * @param {import('electron').App} app
 * @param {import('electron').BrowserWindow} mainWindow
 * @param {object} [options]
 * @returns {import('electron').Tray|null}
 */
export function initTray(app, mainWindow, options = {}) {
  try {
    const iconCandidates = [
      path.join(__dirname, 'assets', 'tray-icon.png'),
      path.join(__dirname, 'assets', 'icons', '32x32.png'),
      path.join(__dirname, 'assets', 'icons', '16x16.png'),
      path.join(__dirname, 'assets', 'icon.png')
    ];

    let iconPath = iconCandidates.find((p) => fs.existsSync(p));
    if (!iconPath) {
      console.warn('[tray] No tray icon found among candidate paths.');
      return null;
    }

    const image = nativeImage.createFromPath(iconPath);
    const trayImage = image.isEmpty() ? image : image.resize({ width: 18, height: 18 });
    const tray = new Tray(trayImage);

    const paths = getAntigravityPaths(options.dataDir);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open Antigravity Conversations',
        click: () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        }
      },
      {
        label: 'Always on Top',
        type: 'checkbox',
        checked: mainWindow ? mainWindow.isAlwaysOnTop() : false,
        click: (item) => {
          if (mainWindow) {
            mainWindow.setAlwaysOnTop(item.checked);
          }
        }
      },
      {
        label: 'Open Storage Directory (~/.gemini)',
        click: () => {
          if (fs.existsSync(paths.geminiRoot)) {
            shell.openPath(paths.geminiRoot);
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Quit Antigravity Conversations',
        click: () => {
          app.isQuitting = true;
          app.quit();
        }
      }
    ]);

    tray.setToolTip('Antigravity Conversations Manager');
    tray.setContextMenu(contextMenu);

    tray.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) {
          if (mainWindow.isFocused()) {
            mainWindow.hide();
          } else {
            mainWindow.focus();
          }
        } else {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    });

    return tray;
  } catch (err) {
    console.warn('[tray] Failed to initialize system tray:', err.message);
    return null;
  }
}
