import { DAYS_IN_LIST, TOTAL } from '../core/consts.ts';
import { recentSeeds, seedToDate } from '../core/day-dates.ts';
import { GameClock } from '../core/game-clock.ts';
import { cellPosition, checkBoard, hasSavedProgress, isCellValue, progressStatus } from '../core/game-rules.ts';
import type { DayMeta, GeneratedPuzzle, GameProgress, StatusKind } from '../core/types.ts';
import type { GameStore, Party } from '../state/store.ts';
import type { createDayStorage } from '../storage/day-storage.ts';
import { requestPuzzle } from './generator-client.ts';

const SAVE_DELAY_MS = 250;
const RANGE_MESSAGE = `Введите число от 1 до ${TOTAL}.`;
const fullFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });

export function createGameController(store: GameStore, storage: ReturnType<typeof createDayStorage>) {
  const clock = new GameClock();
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

    const date = fullFmt.format(seedToDate(puzzle.seed));
    if (phase === 'won') {
      setStatus(`${date}: уровень «${puzzle.title}» решён 🎉`, 'success');
    } else if (progress) {
      setStatus(`${date}: продолжаем с сохранённого прогресса.`, 'info');
    } else {
      setStatus(`${date}: уровень «${puzzle.title}», открыто ${puzzle.open} клеток. Удачи!`, 'info');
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
    setStatus('Генерируем поле дня…', 'info');
    try {
      const puzzle = await requestPuzzle(seed);
      storage.save(puzzle, null);
      applyDay(puzzle, null);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Не удалось открыть день.', 'error');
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
    setStatus('Поле сброшено к начальному состоянию.', 'info');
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
      setStatus('Все клетки заполнены верно — нажмите «Принять».', 'info');
      return;
    }
    const value = party.solution[index]!;
    const cells = [...party.cells];
    cells[index] = value;
    const mistakes = new Set(party.mistakes);
    mistakes.delete(index);
    store.update({ party: { ...party, cells, hinted: new Set([...party.hinted, index]), mistakes } });
    saveProgress();
    const { row, col } = cellPosition(index);
    setStatus(`Подсказка: число ${value} стоит в ряду ${row}, колонке ${col}.`, 'info');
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
      setStatus(`Верно! Игра дня решена 🎉 Уровень «${party.puzzle.title}»`, 'success');
      // TODO (phase 4): animate the solved path.
    } else {
      store.update({ party: { ...party, mistakes: new Set(mistakes) } });
      if (wrong > 0) {
        setStatus(`Ошибок: ${wrong} — клетки подсвечены красным. Пустых клеток: ${empty}.`, 'error');
      } else {
        setStatus(`Ошибок нет, но осталось заполнить клеток: ${empty}.`, 'info');
      }
    }
  }

  function enterCell(index: number, value: number): number | undefined {
    const { party, busy, phase, status } = store.get();
    if (!party || busy || phase !== 'playing' || party.initial[index] !== 0 || party.hinted.has(index)) return;
    const previous = party.cells[index] ?? 0;
    if (!isCellValue(value)) {
      setStatus(RANGE_MESSAGE, 'error');
      return previous;
    }
    if (status.message === RANGE_MESSAGE) setStatus('', 'info');
    if (value !== previous) {
      const cells = [...party.cells];
      cells[index] = value;
      const mistakes = new Set(party.mistakes);
      mistakes.delete(index);
      store.update({ party: { ...party, cells, mistakes } });
      clearTimeout(progressTimer);
      progressTimer = setTimeout(saveProgress, SAVE_DELAY_MS);
    }
    return value;
  }

  return { refreshCalendar, dayMeta, openDay, start, toggle, reset, hint, check, enterCell };
}

export type GameController = ReturnType<typeof createGameController>;
