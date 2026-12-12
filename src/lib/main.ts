import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { app, BrowserWindow, protocol } from 'electron';
declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string;
declare const MAIN_WINDOW_VITE_NAME: string;
import { detectSeated } from './utils/detectSeated';
import { ipcMain } from '@/common/typedIpc';
import ipcListener from '@/lib/ipc/ipcListener';
import { isAllowedMediaPath } from '@/lib/localEditions';
import { LOCAL_MEDIA_SCHEME } from '@/lib/utils/generatePaths';
import launchedGames from './launchedGames';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: LOCAL_MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
};

const handleLocalMedia = async (request: Request): Promise<Response> => {
  const filePath = new URL(request.url).searchParams.get('path');
  if (!filePath || !path.isAbsolute(filePath)) {
    return new Response('Bad Request', { status: 400 });
  }
  if (!isAllowedMediaPath(filePath)) {
    return new Response('Forbidden', { status: 403 });
  }

  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat?.isFile()) {
    return new Response('Not Found', { status: 404 });
  }

  const size = stat.size;
  const headers: Record<string, string> = {
    'Content-Type':
      MIME_TYPES[path.extname(filePath).toLowerCase()] ??
      'application/octet-stream',
    'Accept-Ranges': 'bytes',
  };
  const invalidRange = () =>
    new Response('Range Not Satisfiable', {
      status: 416,
      headers: { 'Content-Range': `bytes */${size}` },
    });

  const rangeHeader = request.headers.get('range');
  let start = 0;
  let end = size - 1;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    const startStr = match?.[1] ?? '';
    const endStr = match?.[2] ?? '';
    if (!match || (startStr === '' && endStr === '')) {
      return invalidRange();
    }
    if (startStr === '') {
      // Suffix range: last N bytes
      const suffixLength = Number(endStr);
      if (suffixLength === 0) return invalidRange();
      start = Math.max(size - suffixLength, 0);
    } else {
      start = Number(startStr);
      if (endStr !== '') end = Math.min(Number(endStr), size - 1);
    }
    if (start >= size || start > end) {
      return invalidRange();
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }

  if (size === 0) {
    return new Response(null, { status: 200, headers });
  }
  headers['Content-Length'] = String(end - start + 1);
  const body = Readable.toWeb(
    fs.createReadStream(filePath, { start, end })
  ) as unknown as ReadableStream;
  return new Response(body, {
    status: rangeHeader ? 206 : 200,
    headers,
  });
};

app.whenReady().then(() => {
  protocol.handle(LOCAL_MEDIA_SCHEME, handleLocalMedia);
});

const createWindow = (): void => {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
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
  ipcListener.setWindow(mainWindow);

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      `${__dirname}/../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`
    );
  }
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.maximize();
  });

  mainWindow.setMenu(null);

  mainWindow.on('focus', () => {
    ipcMain.send<'onBrowserWindowFocus'>(mainWindow, 'onBrowserWindowFocus');
  });
  mainWindow.on('blur', () => {
    ipcMain.send<'onBrowserWindowBlur'>(mainWindow, 'onBrowserWindowBlur');
  });

  // ランチャーのウィンドウが終了したらゲームも終了する。
  // ゲーム起動時に closeHandler をゲームプロセス終了時のコールバックとして登録しているが、
  // プレイ終了ログの送信がランチャーのプロセス終了に間に合わないため、closeHandler をここでも呼び出す必要がある。
  mainWindow.on('close', async (event) => {
    if (launchedGames.get().size === 0) {
      return;
    }
    event.preventDefault();
    await Promise.all(
      Array.from(launchedGames.get()).map(({ process, closeHandler }) => {
        if (process instanceof BrowserWindow) {
          process.close();
          return;
        }
        process.kill();
        return closeHandler();
      })
    );
    mainWindow.close();
  });

  if (process.env.NODE_ENV === 'production') {
    // mainWindow.setMenu(null);
  }
  if (process.env.NODE_ENV === 'development') {
    // Open the DevTools.
    mainWindow.webContents.openDevTools();
  }
  if (process.env.KOUDAISAI === 'true') {
    detectSeated();
  }
};

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', () => {
  ipcListener.init();
  createWindow();
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    ipcListener.init();
    createWindow();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.
