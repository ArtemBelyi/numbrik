import { createLocalPlatform } from './local.ts';
import { tryYandexPlatform } from './yandex.ts';

declare global {
  interface Window {
    YaGames?: unknown;
  }
}

type PlatformOptions = Parameters<typeof createLocalPlatform>[0] & {
  readonly getYaGames?: () => unknown;
};

export async function selectPlatform({
  getYaGames = () => window.YaGames,
  ...localOptions
}: PlatformOptions) {
  const { platform: local, dayStorage } = createLocalPlatform(localOptions);
  await local.init();
  const platform = await tryYandexPlatform(local, getYaGames) ?? local;
  return { platform, dayStorage };
}
