import childProcess from 'child_process';
import path from 'path';
import { BrowserWindow } from 'electron';
import { ipcMain } from '@/common/typedIpc';
import { isKoudaisai } from '@/config';
import { patchPlayLogEnd, postPlayLog } from '@/lib/axios';
import launchedGames from '@/lib/launchedGames';
import { isLocalEdition, resolveLocalEditionGames } from '@/lib/localEditions';
import store from '@/lib/store';
import { generateAbsolutePath } from '@/lib/utils/generatePaths';

export const launchHandler = async (
  window: BrowserWindow | null
): Promise<void> => {
  if (!window) {
    return;
  }
  ipcMain.handle('launch', async (_event, versionId, editionId) => {
    const platform = process.platform;
    if (platform !== 'win32' && platform !== 'darwin') {
      return;
    }
    const local = isLocalEdition(editionId);
    const resolved = local
      ? resolveLocalEditionGames(editionId).find(
          (item) => item.versionId === versionId
        )
      : (() => {
          const found = store
            .get('gameInfo')
            .find((gameInfo) => gameInfo.version.id === versionId);
          return found
            ? {
                versionId: found.version.id,
                game: found,
                fromOfficialStore: true,
              }
            : undefined;
        })();
    if (!resolved) {
      return;
    }
    const { game: gameInfo, fromOfficialStore } = resolved;

    const cp = launch[platform](gameInfo, fromOfficialStore);
    window.minimize();

    let playLogIdPromise: Promise<string | null> = Promise.resolve(null);
    let closed = false;
    const launchedGame = {
      process: cp,
      closeHandler: async () => {
        if (closed) {
          return;
        }
        closed = true;
        launchedGames.remove(launchedGame);
        if (!window.isDestroyed()) {
          window.maximize();
        }
        const playLogID = await playLogIdPromise;
        if (!local && isKoudaisai && playLogID && gameInfo.id) {
          await patchPlayLogEnd(editionId, gameInfo.id, playLogID, new Date());
        }
      },
    };

    if (cp instanceof BrowserWindow) {
      launchedGames.add(launchedGame);
      cp.on('close', launchedGame.closeHandler);
    } else if (cp) {
      launchedGames.add(launchedGame);
      cp.on('error', (error) => {
        console.error('Failed to launch game:', error);
        launchedGame.closeHandler();
      });
      cp.on('close', launchedGame.closeHandler);
    }

    if (!local && isKoudaisai && gameInfo.id) {
      playLogIdPromise = postPlayLog(
        editionId,
        gameInfo.id,
        versionId,
        new Date()
      )
        .then(({ data }) => data.playLogID)
        .catch(() => null);
    }
  });
};

export default launchHandler;

const resolveEntryPath = (
  gameInfo: TraPCollection.LocalGameInfo,
  entryPoint: string,
  fromOfficialStore: boolean
): string => {
  if (path.isAbsolute(entryPoint)) {
    return entryPoint;
  }
  if (fromOfficialStore && gameInfo.version?.id) {
    return generateAbsolutePath(
      path.join('games', gameInfo.version.id, 'dist', entryPoint)
    );
  }
  return generateAbsolutePath(entryPoint);
};

const launchBrowserApp = (url: string) => {
  // Create the browser window.
  const gameWindow = new BrowserWindow({
    height: 720,
    width: 1280,
    minHeight: 720,
    minWidth: 1280,
    // fullscreen: true,
    webPreferences: {
      // webSecurity: process.env.NODE_ENV !== 'development', // developmentのときのみローカルファイルへのアクセスを許可する
      preload: path.join(__dirname, 'preload.cjs'),
    },
    show: false,
  });

  // and load the index.html of the app.
  gameWindow.loadURL(url);
  gameWindow.once('ready-to-show', () => {
    gameWindow.show();
    gameWindow.maximize();
  });
  if (process.env.NODE_ENV === 'development') {
    // Open the DevTools.
    gameWindow.webContents.openDevTools();
  }
  gameWindow.setMenu(null);
  return gameWindow;
};

const launch: Record<
  TraPCollection.Platform,
  (
    gameInfo: TraPCollection.LocalGameInfo,
    fromOfficialStore: boolean
  ) => childProcess.ChildProcess | BrowserWindow
> = {
  win32: (gameInfo, fromOfficialStore) => {
    switch (gameInfo.info.type) {
      case 'url':
        return launchBrowserApp(gameInfo.info.url);
      case 'app': {
        const absEntryPath = resolveEntryPath(
          gameInfo,
          gameInfo.info.entryPoint,
          fromOfficialStore
        );
        const ext = path.extname(absEntryPath).toLowerCase();
        if (ext === '.bat' || ext === '.cmd') {
          return childProcess.spawn(
            process.env.ComSpec ?? 'cmd.exe',
            ['/d', '/s', '/c', `"${absEntryPath}"`],
            {
              stdio: 'ignore',
              cwd: path.dirname(absEntryPath),
              windowsVerbatimArguments: true,
            }
          );
        }
        return childProcess.spawn(absEntryPath, [], {
          stdio: 'ignore',
          cwd: path.dirname(absEntryPath),
        });
      }
      case 'jar': {
        const absEntryPath = resolveEntryPath(
          gameInfo,
          gameInfo.info.entryPoint,
          fromOfficialStore
        );
        return childProcess.spawn(
          'javaw',
          ['-jar', path.basename(absEntryPath)],
          {
            stdio: 'ignore',
            cwd: path.dirname(absEntryPath),
          }
        );
      }
    }
  },
  darwin: (gameInfo, fromOfficialStore) => {
    switch (gameInfo.info.type) {
      case 'url':
        return launchBrowserApp(gameInfo.info.url);
      case 'app':
      case 'jar': {
        const absEntryPath = resolveEntryPath(
          gameInfo,
          gameInfo.info.entryPoint,
          fromOfficialStore
        );
        return childProcess.spawn('open', ['-W', absEntryPath]);
      }
    }
  },
};

// linux: {
//   app: (url) =>
//     childProcess.spawn('./' + path.basename(url), {
//       stdio: 'ignore',
//       cwd: path.dirname(url),
//     }),
//   jar: (url) =>
//     childProcess.spawn('./' + path.basename(url), {
//       stdio: 'ignore',
//       cwd: path.dirname(url),
//     }),
//   url: (url) => childProcess.spawn('sensible-browser', [url]),
// },
// };
