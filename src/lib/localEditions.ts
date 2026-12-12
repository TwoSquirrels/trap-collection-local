import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { localStoreName } from '@/config';
import store from '@/lib/store';
import { generateAbsolutePath } from '@/lib/utils/generatePaths';

const getLocalConfigPath = (): string =>
  path.join(app.getPath('userData'), `${localStoreName}.json`);

let initialized = false;

const ensureLocalConfigFile = (configPath: string): void => {
  if (initialized) {
    return;
  }
  initialized = true;
  if (fs.existsSync(configPath)) {
    return;
  }
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(
      configPath,
      `${JSON.stringify({ localEditions: [] }, null, 2)}\n`,
      'utf8'
    );
  } catch (error) {
    console.error('Failed to initialize local config file:', error);
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isValidLocalGameInfo = (
  value: unknown
): value is TraPCollection.LocalGameInfo => {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.name !== 'string') {
    return false;
  }
  if (!isRecord(value.poster) || typeof value.poster.path !== 'string') {
    return false;
  }
  if (
    value.video !== undefined &&
    (!isRecord(value.video) || typeof value.video.path !== 'string')
  ) {
    return false;
  }
  if (!isRecord(value.info) || typeof value.info.type !== 'string') {
    return false;
  }
  if (value.info.type === 'app' || value.info.type === 'jar') {
    return typeof value.info.entryPoint === 'string';
  }
  if (value.info.type === 'url') {
    return typeof value.info.url === 'string';
  }
  return false;
};

const isValidLocalEdition = (
  value: unknown
): value is TraPCollection.LocalEdition => {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value.name === 'string' && Array.isArray(value.games);
};

const readRawLocalEditions = (): TraPCollection.LocalEdition[] => {
  const configPath = getLocalConfigPath();
  ensureLocalConfigFile(configPath);
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.localEditions)) {
      return [];
    }
    return parsed.localEditions.filter(
      (item): item is TraPCollection.LocalEdition => {
        if (!isValidLocalEdition(item)) {
          console.warn('Skipping invalid localEdition entry in local config');
          return false;
        }
        return true;
      }
    );
  } catch (error) {
    console.error(`Failed to read ${configPath}:`, error);
    return [];
  }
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
  fromOfficialStore: boolean;
};

export const resolveLocalEditionGames = (
  editionId: string
): ResolvedLocalGame[] => {
  const edition = readRawLocalEditions().find(
    (item, index) => getLocalEditionId(item, index) === editionId
  );
  if (!edition) {
    return [];
  }

  const storedGames = store.get('gameInfo');
  return edition.games.flatMap((entry, index): ResolvedLocalGame[] => {
    if (typeof entry === 'string') {
      const found = storedGames.find((g) => g.version.id === entry);
      return found
        ? [
            {
              versionId: found.version.id,
              game: found,
              fromOfficialStore: true,
            },
          ]
        : [];
    }
    if (!isValidLocalGameInfo(entry)) {
      console.warn(
        `Skipping invalid game entry at index ${index} in local edition "${edition.name}"`
      );
      return [];
    }
    return [
      {
        versionId: entry.version?.id ?? `local-${editionId}-${index}`,
        game: entry,
        fromOfficialStore: false,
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
  return readRawLocalEditions().some((edition) =>
    edition.games.some(
      (entry) =>
        typeof entry !== 'string' &&
        isValidLocalGameInfo(entry) &&
        matchesGameMedia(entry, target)
    )
  );
};
