import { readProfile } from '../core/profile.ts';
import type { Platform } from '../platform/platform.ts';
import type { GameStore } from '../state/store.ts';

export async function connectProfile(store: GameStore, platform: Pick<Platform, 'loadProfile' | 'saveProfile'>) {
  try {
    const result = readProfile(await platform.loadProfile());
    // Keep an unreadable newer save intact even if this session earns progress.
    if (result.status === 'unsupported') return;
    if (result.status === 'ready') store.update({ profile: result.profile });
  } catch (error) {
    console.warn('Could not load the profile', error);
    return;
  }

  store.subscribe(({ profile }, previous) => {
    if (profile !== previous.profile) {
      void platform.saveProfile(profile).catch((error: unknown) => console.warn('Could not save the profile', error));
    }
  });
}
