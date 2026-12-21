import { isProfileBlob } from '../core/profile.ts';
import { createDayStorage } from '../storage/day-storage.ts';
import type { Platform, ProfileBlob } from './platform.ts';

const PROFILE_KEY = 'numbrik:profile';

interface LocalOptions {
  readonly lang: string;
  readonly onStorageUnavailable: (unavailable: boolean) => void;
  readonly getStorage?: () => Pick<Storage, 'getItem' | 'setItem'>;
}

function readBlob(raw: string | null): ProfileBlob | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    return isProfileBlob(data) ? data : null;
  } catch {
    return null;
  }
}

export function createLocalPlatform({
  lang,
  onStorageUnavailable,
  getStorage = () => window.localStorage,
}: LocalOptions) {
  const unavailable = { days: false, profile: false };
  let profileJson: string | null | undefined;

  function reportStorage(key: keyof typeof unavailable, failed: boolean): void {
    const wasUnavailable = unavailable.days || unavailable.profile;
    unavailable[key] = failed;
    const isUnavailable = unavailable.days || unavailable.profile;
    if (wasUnavailable !== isUnavailable) onStorageUnavailable(isUnavailable);
  }

  const dayStorage = createDayStorage(getStorage, (failed) => reportStorage('days', failed));

  const platform: Platform = {
    name: 'local',
    lang,
    init: async () => {},
    loadingReady: () => {},
    gameplayStart: () => {},
    gameplayStop: () => {},
    isAuthorized: () => false,
    authorize: async () => false,
    playerName: () => null,
    async loadProfile() {
      if (profileJson === undefined) {
        try {
          profileJson = getStorage().getItem(PROFILE_KEY);
        } catch {
          reportStorage('profile', true);
          return null;
        }
        reportStorage('profile', false);
      }
      return readBlob(profileJson);
    },
    async saveProfile(blob) {
      let raw: string;
      try {
        raw = JSON.stringify(blob);
      } catch {
        return;
      }
      profileJson = raw;
      try {
        getStorage().setItem(PROFILE_KEY, raw);
      } catch {
        reportStorage('profile', true);
        return;
      }
      reportStorage('profile', false);
    },
    submitScore: async () => {},
    getLeaderboard: async () => ({ status: 'unavailable' }),
  };

  return { platform, dayStorage };
}
