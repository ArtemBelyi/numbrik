import { DAYS_IN_LIST, TOTAL } from '../core/consts.ts';
import { recentSeeds, seedToDate } from '../core/day-dates.ts';
import { GameClock } from '../core/game-clock.ts';
import { cellPosition, checkBoard, hasSavedProgress, isCellValue, progressStatus } from '../core/game-rules.ts';
import type { DayMeta, GeneratedPuzzle, GameProgress } from '../core/types.ts';
import type { I18n } from '../i18n/index.ts';
import type { GameStore, Party, StatusKind } from '../state/store.ts';
import type { createDayStorage } from '../storage/day-storage.ts';
import { PuzzleRequestError, requestPuzzle } from './generator-client.ts';

const SAVE_DELAY_MS = 250;

function withCellValue(party: Party, index: number, value: number): Party {
  const cells = [...party.cells];
  cells[index] = value;
  if (!party.mistakes.has(index)) return { ...party, cells };
  const mistakes = new Set(party.mistakes);
  mistakes.delete(index);
  return { ...party, cells, mistakes };
}

export function createGameController(
  store: GameStore,
  storage: ReturnType<typeof createDayStorage>,
  { t, fullDate, difficultyName }: I18n,
) {
  const clock = new GameClock();
  const rangeMessage = t('status.range', { total: TOTAL });
  let clockTick: ReturnType<typeof setInterval> | undefined;
  let progressTimer: ReturnType<typeof setTimeout> | undefined;

  function setStatus(message: string, kind: StatusKind): void {
    store.update({ status: { message, kind } });
  }

  function saveProgress(): void {
    clearTimeout(progressTimer);
    progressTimer = undefined;
    const { party, phase } = store.get();
    if (!party) return;

    const progress: GameProgress = {
      cells: [...party.cells],
      hinted: [...party.hinted],
      won: phase === 'won',
      elapsedMs: Math.floor(clock.elapsedMs),
    };
    storage.save(party.puzzle, hasSavedProgress(party.initial, progress) ? progress : null);
  }

  function dayMeta(seed: number): DayMeta {
    const { party, phase } = store.get();
    if (party?.puzzle.seed === seed) {
      return { info: party.puzzle, status: progressStatus(party.initial, party.cells, phase === 'won') };
    }
    const record = storage.read(seed);
    if (!record) return { info: null, status: 'new' };
    const { puzzle, progress } = record;
    return {
      info: puzzle,
      status: progress ? progressStatus(puzzle.initial.flat(), progress.cells, progress.won) : 'new',
    };
  }

  function applyDay(puzzle: GeneratedPuzzle, progress: GameProgress | null): void {
    const initial = puzzle.initial.flat();
    const phase = progress?.won ? 'won' : progress ? 'paused' : 'ready';
    const elapsedMs = progress?.elapsedMs ?? 0;
    clock.reset(elapsedMs);
    const party: Party = {
      puzzle,
      initial,
      solution: puzzle.solution.flat(),
      cells: initial.map((given, i) => given || progress?.cells[i] || 0),
      hinted: new Set(progress?.hinted),
      mistakes: new Set(),
    };
    store.update({ party, phase, elapsedMs });

    const date = fullDate(seedToDate(puzzle.seed));
    const level = difficultyName(puzzle.difficulty);
    if (phase === 'won') {
      setStatus(t('status.wonDay', { date, level }), 'success');
    } else if (progress) {
      setStatus(t('status.resumedDay', { date }), 'info');
    } else {
      setStatus(t('status.newDay', { date, level, open: puzzle.open }), 'info');
    }
  }

  async function openDay(seed: number): Promise<void> {
    const { busy, party } = store.get();
    if (busy || seed === party?.puzzle.seed) return;
    pause();

    const cached = storage.read(seed);
    if (cached) {
      applyDay(cached.puzzle, cached.progress);
      return;
    }

    store.update({ busy: true });
    setStatus(t('status.generating'), 'info');
    try {
      const puzzle = await requestPuzzle(seed);
      storage.save(puzzle, null);
      applyDay(puzzle, null);
    } catch (err) {
      console.error('Could not open daily puzzle', seed, err);
      setStatus(err instanceof PuzzleRequestError ? t(`generator.${err.reason}`) : t('error.openDay'), 'error');
    } finally {
      store.update({ busy: false });
      refreshCalendar();
    }
  }

  function refreshCalendar(): void {
    const { busy, daySeeds, party } = store.get();
    if (busy) return;
    const seeds = recentSeeds(DAYS_IN_LIST);
    const [today] = seeds;
    if (today === undefined || today === daySeeds[0]) return;

    storage.prune(seeds.at(-1) ?? today);
    store.update({ daySeeds: seeds });
    if (!party || !seeds.includes(party.puzzle.seed)) void openDay(today);
  }

  function start(): void {
    const { party, busy, phase } = store.get();
    if (!party || busy || (phase !== 'ready' && phase !== 'paused')) return;
    clock.start();
    clockTick = setInterval(() => store.update({ elapsedMs: clock.elapsedMs }), 250);
    store.update({ phase: 'playing', elapsedMs: clock.elapsedMs });
  }

  function stopClock(): void {
    clock.pause();
    clearInterval(clockTick);
    clockTick = undefined;
  }

  function pause(): void {
    if (store.get().phase !== 'playing') return;
    stopClock();
    store.update({ phase: 'paused', elapsedMs: clock.elapsedMs });
    saveProgress();
  }

  function toggle(): void {
    if (store.get().phase === 'playing') pause();
    else start();
  }

  function reset(): boolean {
    const { party, busy } = store.get();
    if (!party || busy) return false;
    stopClock();
    clock.reset();
    store.update({
      party: { ...party, cells: [...party.initial], hinted: new Set(), mistakes: new Set() },
      phase: 'ready',
      elapsedMs: 0,
    });
    saveProgress();
    setStatus(t('status.reset'), 'toast');
    return true;
  }

  function hint(): number | undefined {
    const { party, busy, phase } = store.get();
    if (!party || busy || phase !== 'playing') return;
    const candidates: number[] = [];
    for (let i = 0; i < TOTAL; i++) {
      if ((party.initial[i] ?? 0) === 0 && !party.hinted.has(i) && party.cells[i] !== party.solution[i]) {
        candidates.push(i);
      }
    }
    const index = candidates[Math.floor(Math.random() * candidates.length)];
    if (index === undefined) {
      setStatus(t('status.allCorrect'), 'info');
      return;
    }
    const value = party.solution[index]!;
    store.update({ party: { ...withCellValue(party, index, value), hinted: new Set([...party.hinted, index]) } });
    saveProgress();
    const { row, col } = cellPosition(index);
    setStatus(t('status.hint', { value, row, col }), 'toast');
    return index;
  }

  function check(): void {
    const { party, busy, phase } = store.get();
    if (!party || busy || phase !== 'playing') return;
    const { mistakes, empty } = checkBoard(party.cells, party.solution);
    const wrong = mistakes.length;
    if (wrong === 0 && empty === 0) {
      stopClock();
      store.update({ party: { ...party, mistakes: new Set() }, phase: 'won', elapsedMs: clock.elapsedMs });
      saveProgress();
      setStatus(t('status.won', { level: difficultyName(party.puzzle.difficulty) }), 'success');
      // TODO (phase 4): animate the solved path.
    } else {
      store.update({ party: { ...party, mistakes: new Set(mistakes) } });
      if (wrong > 0) {
        setStatus(t('status.mistakes', { wrong, empty }), 'error');
      } else {
        setStatus(t('status.empty', { empty }), 'info');
      }
    }
  }

  function enterCell(index: number, value: number): number | undefined {
    const { party, busy, phase, status } = store.get();
    if (!party || busy || phase !== 'playing' || party.initial[index] !== 0 || party.hinted.has(index)) return;
    const previous = party.cells[index] ?? 0;
    if (!isCellValue(value)) {
      setStatus(rangeMessage, 'error');
      return previous;
    }
    if (status.message === rangeMessage) setStatus('', 'info');
    if (value !== previous) {
      store.update({ party: withCellValue(party, index, value) });
      clearTimeout(progressTimer);
      progressTimer = setTimeout(saveProgress, SAVE_DELAY_MS);
    }
    return value;
  }

  return { refreshCalendar, dayMeta, openDay, start, toggle, reset, hint, check, enterCell };
}

export type GameController = ReturnType<typeof createGameController>;
