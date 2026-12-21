import type { Platform } from './platform.ts';

const INIT_TIMEOUT_MS = 3000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasInit(value: unknown): value is { init(): unknown } {
  return (isObject(value) || typeof value === 'function') && 'init' in value && typeof value.init === 'function';
}

function sdkLanguage(sdk: Record<string, unknown>): string | undefined {
  const { environment } = sdk;
  if (!isObject(environment) || !isObject(environment.i18n)) return;
  const { lang } = environment.i18n;
  return typeof lang === 'string' ? lang.trim() || undefined : undefined;
}

export async function tryYandexPlatform(local: Platform, getYaGames: () => unknown): Promise<Platform | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const yaGames = getYaGames();
    if (!hasInit(yaGames)) return null;

    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), INIT_TIMEOUT_MS);
    });
    const sdk = await Promise.race([yaGames.init(), deadline]);
    if (!isObject(sdk)) return null;

    // Phase 5 adds SDK services. The cache and profile still use the local adapter.
    return { ...local, name: 'yandex', lang: sdkLanguage(sdk) ?? local.lang };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
