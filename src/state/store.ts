import type { GeneratedPuzzle, StatusKind } from '../core/types.ts';

export type GamePhase = 'ready' | 'playing' | 'paused' | 'won';

export interface Party {
  readonly puzzle: GeneratedPuzzle;
  readonly initial: readonly number[];
  readonly solution: readonly number[];
  readonly cells: readonly number[];
  readonly hinted: ReadonlySet<number>;
  readonly mistakes: ReadonlySet<number>;
}

export interface GameState {
  readonly profile: null; // Phase 2 introduces the persisted profile.
  readonly party: Party | null;
  readonly phase: GamePhase;
  readonly elapsedMs: number;
  readonly daySeeds: readonly number[];
  readonly busy: boolean;
  readonly storageUnavailable: boolean;
  readonly status: Readonly<{ message: string; kind: StatusKind }>;
}

type Listener = (state: GameState, previous: GameState) => void;

export function createStore() {
  let state: GameState = {
    profile: null,
    party: null,
    phase: 'ready',
    elapsedMs: 0,
    daySeeds: [],
    busy: false,
    storageUnavailable: false,
    status: { message: '', kind: 'info' },
  };
  const listeners = new Set<Listener>();

  function update(patch: Partial<GameState>): void {
    const previous = state;
    state = { ...previous, ...patch };
    for (const listener of listeners) listener(state, previous);
  }

  function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  return { get: () => state, update, subscribe };
}

export type GameStore = ReturnType<typeof createStore>;
