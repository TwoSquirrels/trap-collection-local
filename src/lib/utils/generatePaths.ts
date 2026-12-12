import path from 'path';
import { app } from 'electron';

/**
 * ローカルファイルのパスを生成する
 * @param type `artworks` or `games`
 * @param id `UUIDv4`
 * @param file `game.exe` or `poster.png` or `video.mp4`
 * @example createLocalPath('artworks', id, 'poster.png') // 'artworks/31acb96b-df71-4823-bf16-6efa80edd6b8/poster.png'
 */
export const generateLocalPath = (
  type: 'games',
  gameVersionId: string,
  file?: string
): string => {
  if (file) {
    return path.join(type, gameVersionId, file);
  } else {
    return path.join(type, gameVersionId);
  }
};

export const LOCAL_MEDIA_SCHEME = 'local-media';

/**
 * リソースの絶対パスを生成する
 * すでに絶対パスの場合はそのまま返す
 * @param localPath
 * @example
 * generateAbsolutePath(localPath) // 'C:/Users/Username/AppData/Roaming/trap-collection/contents'
 */
export const generateAbsolutePath = (localPath: string): string => {
  if (path.isAbsolute(localPath)) {
    return localPath;
  }
  return path.join(app.getPath('userData'), 'contents', localPath);
};

export const toLocalMediaUrl = (filePath: string): string => {
  const absPath = generateAbsolutePath(filePath);
  return `${LOCAL_MEDIA_SCHEME}://file?path=${encodeURIComponent(absPath)}`;
};
