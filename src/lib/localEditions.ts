import path from 'path';
import StoreImport from 'electron-store';
import { localStoreName } from '@/config';
import store from '@/lib/store';
import { generateAbsolutePath } from '@/lib/utils/generatePaths';

const Store = ((StoreImport as unknown as { default?: typeof StoreImport })
  .default ?? StoreImport) as typeof StoreImport;

type LocalStoreSchema = {
  localEditions: TraPCollection.LocalEdition[];
};

const localStore = new Store<LocalStoreSchema>({
  defaults: {
    localEditions: [],
  },
  watch: true,
  name: localStoreName,
});

const readRawLocalEditions = (): TraPCollection.LocalEdition[] => {
  const editions = localStore.get('localEditions');
  return Array.isArray(editions) ? editions : [];
};

const getLocalEditionId = (
  edition: TraPCollection.LocalEdition,
  index: number
): string => edition.id ?? `local-edition-${index}`;

export const getLocalEditions = (): TraPCollection.LauncherVersion[] => {
  return readRawLocalEditions().map((edition, index) => ({
    id: getLocalEditionId(edition, index),
    productKey: '',
    name: edition.name,
    isLocal: true,
  }));
};

export const isLocalEdition = (editionId: string): boolean => {
  return readRawLocalEditions().some(
    (edition, index) => getLocalEditionId(edition, index) === editionId
  );
};

export type ResolvedLocalGame = {
  versionId: string;
  game: TraPCollection.LocalGameInfo;
};

export const resolveLocalEditionGames = (
  editionId: string
): ResolvedLocalGame[] => {
  const edition = readRawLocalEditions().find(
    (item, index) => getLocalEditionId(item, index) === editionId
  );
  if (!edition || !Array.isArray(edition.games)) {
    return [];
  }

  const storedGames = store.get('gameInfo');
  return edition.games.flatMap((entry, index): ResolvedLocalGame[] => {
    if (typeof entry === 'string') {
      const found = storedGames.find((g) => g.version.id === entry);
      return found ? [{ versionId: found.version.id, game: found }] : [];
    }
    return [
      {
        versionId: entry.version?.id ?? `local-${editionId}-${index}`,
        game: entry,
      },
    ];
  });
};

const normalizeMediaPath = (filePath: string): string => {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

const matchesGameMedia = (
  game: Pick<TraPCollection.LocalGameInfo, 'poster' | 'video'>,
  target: string
): boolean => {
  if (
    game.poster?.path &&
    normalizeMediaPath(generateAbsolutePath(game.poster.path)) === target
  ) {
    return true;
  }
  if (
    game.video?.path &&
    normalizeMediaPath(generateAbsolutePath(game.video.path)) === target
  ) {
    return true;
  }
  return false;
};

export const isAllowedMediaPath = (filePath: string): boolean => {
  const target = normalizeMediaPath(filePath);
  if (store.get('gameInfo').some((game) => matchesGameMedia(game, target))) {
    return true;
  }
  return readRawLocalEditions().some(
    (edition) =>
      Array.isArray(edition.games) &&
      edition.games.some(
        (entry) => typeof entry !== 'string' && matchesGameMedia(entry, target)
      )
  );
};
