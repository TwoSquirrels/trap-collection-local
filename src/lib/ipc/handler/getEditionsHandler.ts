import { ipcMain } from '@/common/typedIpc';
import { getEditionInfo, postLauncherLogin } from '@/lib/axios';
import { getLocalEditions } from '@/lib/localEditions';
import store from '@/lib/store';

export const getEditionsHandler = (): void => {
  ipcMain.handle('getEditions', async () => {
    const launcherVersions = store.get('launcherVersions') ?? [];
    const launcherVersionsWithName = await Promise.all(
      launcherVersions.map(async (launcherVersion) => {
        try {
          const { data } = await postLauncherLogin(launcherVersion.productKey);
          store.set('token', data.accessToken);
          const editionInfo = await getEditionInfo();
          return {
            id: launcherVersion.id,
            productKey: launcherVersion.productKey,
            name: editionInfo.data.name,
          };
        } catch {
          return launcherVersion;
        }
      })
    );
    store.set('launcherVersions', launcherVersionsWithName);
    return [...launcherVersionsWithName, ...getLocalEditions()];
  });
};
