import type { ProfileBlob } from '../core/profile.ts';

export type { ProfileBlob } from '../core/profile.ts';

export interface LeaderboardEntry {
  readonly rank: number;
  readonly score: number;
  readonly playerName: string | null;
}

export type LeaderboardView =
  | { readonly status: 'unavailable' }
  | {
    readonly status: 'ready';
    readonly entries: readonly LeaderboardEntry[];
    readonly player: LeaderboardEntry | null;
  };

export interface Platform {
  /** Initializes the adapter without rejecting. */
  init(): Promise<void>;
  readonly name: 'yandex' | 'local';
  readonly lang: string;
  loadingReady(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  isAuthorized(): boolean;
  authorize(): Promise<boolean>;
  playerName(): string | null;
  /** The returned payload still needs validation and migration. */
  loadProfile(): Promise<ProfileBlob | null>;
  saveProfile(blob: ProfileBlob): Promise<void>;
  submitScore(board: string, score: number): Promise<void>;
  getLeaderboard(board: string, opts: { top: number; around: number }): Promise<LeaderboardView>;
  showRewarded?(): Promise<boolean>;
  showInterstitial?(): Promise<void>;
}
