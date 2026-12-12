import { ipcMain } from '@/common/typedIpc';
import { getEditionGames, getEditionInfo } from '@/lib/axios';
import { resolveLocalEditionGames } from '@/lib/localEditions';
import store from '@/lib/store';
import { toLocalMediaUrl } from '@/lib/utils/generatePaths';

const toRendererGameInfo = (
  gameInfo: TraPCollection.LocalGameInfo,
  versionId: string
): TraPCollection.RendererGameInfo => ({
  id: gameInfo.id ?? versionId,
  versionId,
  name: gameInfo.name,
  poster: toLocalMediaUrl(gameInfo.poster.path),
  video: gameInfo.video ? toLocalMediaUrl(gameInfo.video.path) : undefined,
  description: gameInfo.description ?? '',
  versionName: gameInfo.version?.name ?? '',
  type: gameInfo.info.type,
});

export const getGameInfoHandler = (): void => {
  ipcMain.handle('getGameInfo', async (_event, localEditionId) => {
    if (localEditionId) {
      return resolveLocalEditionGames(localEditionId).map(
        ({ versionId, game }) => toRendererGameInfo(game, versionId)
      );
    }

    const gameInfos = store.get('gameInfo');
    const {
      data: { id: editionID },
    } = await getEditionInfo();
    const { data: editionGames } = await getEditionGames(editionID);
    return editionGames.flatMap((editionGame) => {
      const gameInfo = gameInfos.find((gameInfo) => {
        return gameInfo.version.id === editionGame.version.id;
      });
      return gameInfo
        ? [toRendererGameInfo(gameInfo, gameInfo.version.id)]
        : [];
    });
  });
};

export default getGameInfoHandler;
