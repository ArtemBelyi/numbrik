import './styles.css';
import { generatePuzzle, pickCombo } from './generator.ts';
import GeneratorWorker from './generator.worker.ts?worker';
import {
  emptyStore,
  isArrayOf,
  isBoolean,
  isCellValue,
  isDailyStore,
  isDifficulty,
  isGrid,
  isHintIndex,
  isInputElement,
  isNumber,
  isObject,
  isString,
  qs,
  recentSeeds,
  requireApp,
  seedToDate,
} from './utils.ts';
import { DAYS_IN_LIST, SIZE, STORAGE_KEY, TOTAL } from './consts.ts';

import type {
  DailyStore,
  DayMeta,
  DayStatus,
  DayUi,
  GeneratedPuzzle,
  GameProgress,
  StatusKind,
  StoredDay,
  WorkerRequest,
  WorkerResponse,
} from './types.ts';

const app: HTMLElement = requireApp();

let store: DailyStore = { days: {} };
let currentSeed = 0;
let current: GeneratedPuzzle | null = null;
let initial: number[] = [];
let solution: number[] = [];
let busy = false;

// Текущее состояние.
let cells: number[] = [];
let hinted = new Set<number>();
let hints = 0;
let won = false;

// DOM.
const inputs: HTMLInputElement[] = [];
const dayButtons = new Map<number, DayUi>();
const controlBtns: HTMLButtonElement[] = [];
let boardEl: HTMLElement;
let metaEl: HTMLElement;
let statusEl: HTMLElement;
let daysEl: HTMLElement;

/* ---------- даты ---------- */

const dayFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('ru', { weekday: 'short' });
const fullFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- localStorage ---------- */

function loadStore(): DailyStore {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return emptyStore();

  try {
    const data: unknown = JSON.parse(raw);
    return isDailyStore(data) ? data : emptyStore();
  } catch {
    return emptyStore();
  }
}

let storageWarned = false;

function saveStore(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Хранилище переполнено или недоступно (приватный режим и т.п.):
    // игра продолжается в памяти, просто без сохранений.
    if (!storageWarned) {
      storageWarned = true;
      setStatus('Не удалось сохранить прогресс — игра продолжится без сохранений.', 'error');
    }
  }
}

/** Чистим записи вне списка дней (старые и битые) — стор не растёт бесконечно. */
function pruneStore(seeds: number[]): void {
  const cutoff = seeds[seeds.length - 1] ?? 0;
  let changed = false;
  for (const key of Object.keys(store.days)) {
    const seed = Number(key);
    if (!Number.isInteger(seed) || seed < cutoff) {
      delete store.days[key];
      changed = true;
    }
  }
  if (changed) saveStore();
}

function getPuzzle(v: unknown): GeneratedPuzzle | null {
  if (!isObject(v)) return null;
  const p = v as Record<string, unknown>;

  if (
    !isNumber(p.seed) ||
    !isNumber(p.open) ||
    !isDifficulty(p.difficulty) ||
    !isGrid(p.initial) ||
    !isGrid(p.solution)
  ) {
    return null;
  }

  return {
    seed: p.seed,
    difficulty: p.difficulty,
    title: isString(p.title) ? p.title : '',
    maskIndex: isNumber(p.maskIndex) ? p.maskIndex : 0,
    size: SIZE,
    open: p.open,
    attempts: isNumber(p.attempts) ? p.attempts : 0,
    initial: p.initial,
    solution: p.solution,
  };
}

function getProgress(v: unknown): GameProgress | null {
  if (!isObject(v)) return null;
  const p = v as Record<string, unknown>;

  // Без проверки длины короткий прогресс создал бы дырки в cells,
  // которые JSON.stringify превратит в null — и при загрузке прогресс потеряется.
  if (!isArrayOf(p.cells, isNumber) || p.cells.length !== TOTAL) return null;

  return {
    cells: p.cells.map((cell) => (isCellValue(cell) ? cell : 0)),
    hinted: isArrayOf(p.hinted, isNumber) ? p.hinted.filter(isHintIndex) : [],
    hints: isNumber(p.hints) ? p.hints : 0,
    won: isBoolean(p.won) ? p.won : false,
  };
}

function getRecord(seed: number): StoredDay {
  const rec = store.days[String(seed)];
  if (!rec) return { puzzle: null, progress: null };
  return { puzzle: getPuzzle(rec.puzzle), progress: getProgress(rec.progress) };
}

function saveCurrentProgress(): void {
  if (!current || currentSeed === 0) return;

  store.days[String(currentSeed)] = {
    puzzle: current,
    progress: { cells: [...cells], hinted: [...hinted], hints, won },
  };
  saveStore();
}

function cachePuzzle(puzzle: GeneratedPuzzle): void {
  const key = String(puzzle.seed);
  const rec = store.days[key];
  // Перегенерация бывает и при битой записи с живым прогрессом — не затираем его.
  store.days[key] = { puzzle, progress: rec?.progress ?? null };
  saveStore();
}

/* ---------- генерация в воркере ---------- */

let worker: Worker | null = null;

function generateAsync(seed: number): Promise<GeneratedPuzzle> {
  if (typeof Worker === 'undefined') return Promise.resolve(generatePuzzle(seed));
  worker ??= new GeneratorWorker();
  const w = worker;
  return new Promise<GeneratedPuzzle>((resolve, reject) => {
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      if (e.data.seed !== seed) return;
      cleanup();
      if (e.data.ok) resolve(e.data.puzzle);
      else reject(new Error(e.data.error));
    };
    const onError = () => {
      cleanup();
      worker = null; // следующий запрос создаст воркер заново
      reject(new Error('воркер генерации недоступен'));
    };
    const cleanup = () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    const request: WorkerRequest = { seed };
    w.postMessage(request);
  });
}

/* ---------- отрисовка ---------- */

function renderCell(i: number): void {
  const input = inputs[i];
  if (!input) return;

  const v = cells[i] ?? 0;
  input.value = v === 0 ? '' : String(v);
  input.classList.remove('cell--error');
  const given = (initial[i] ?? 0) !== 0;
  const isHint = hinted.has(i);
  input.classList.toggle('cell--given', given);
  input.classList.toggle('cell--hint', isHint);
  input.readOnly = given || isHint || won;
}

function renderAllCells(): void {
  for (let i = 0; i < TOTAL; i++) renderCell(i);
  boardEl.classList.toggle('board--won', won);
}

function buildBoard(): void {
  boardEl.innerHTML = '';
  boardEl.style.setProperty('--n', String(SIZE));
  inputs.length = 0;
  for (let i = 0; i < TOTAL; i++) {
    const input = document.createElement('input');
    input.className = 'cell';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 2;
    input.dataset.index = String(i);
    const row = Math.floor(i / SIZE) + 1;
    const col = (i % SIZE) + 1;
    input.setAttribute('aria-label', `Ряд ${row}, колонка ${col}`);
    boardEl.appendChild(input);
    inputs.push(input);
  }
}

function updateMetaInfo(): void {
  if (!current) return;

  metaEl.textContent =
    `${fullFmt.format(seedToDate(currentSeed))} · уровень «${current.title}» · ` +
    `открыто ${current.open} из ${TOTAL}`;
}

function setStatus(message: string, kind: StatusKind): void {
  statusEl.textContent = message;
  statusEl.className = `status status--${kind}`;
}

function focusCell(i: number): void {
  if (i >= 0 && i < TOTAL) inputs[i]?.focus();
}
// TODO - ?
function setBusy(on: boolean): void {
  busy = on;
  for (const { btn } of dayButtons.values()) btn.disabled = on;
  for (const btn of controlBtns) btn.disabled = on;
}

/* ---------- панель дней ---------- */

function buildSidebar(seeds: number[]): void {
  daysEl.innerHTML = '';
  dayButtons.clear();
  const todaySeed = seeds[0]!;
  for (const seed of seeds) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'day';
    btn.dataset.seed = String(seed);

    const isToday = seed === todaySeed;
    const date = seedToDate(seed);
    const label = isToday ? 'Сегодня' : `${dayFmt.format(date)}, ${weekdayFmt.format(date)}`;

    const text = document.createElement('span');
    text.className = 'day__text';
    const labelEl = document.createElement('span');
    labelEl.className = 'day__label';
    labelEl.textContent = label;
    const subEl = document.createElement('span');
    subEl.className = 'day__sub';
    text.append(labelEl, subEl);

    const badgeEl = document.createElement('span');
    badgeEl.className = 'day__status';

    btn.append(text, badgeEl);
    btn.addEventListener('click', () => void openDay(seed));
    daysEl.appendChild(btn);
    dayButtons.set(seed, { btn, sub: subEl, status: badgeEl });
  }
  refreshSidebar();
}

/**
 * Лёгкое чтение записи дня без тяжёлой валидации кэша — вызывается часто
 * (в том числе на каждый ввод), поэтому никаких sanitize/querySelector.
 */
// TODO - ?
function dayMeta(seed: number): DayMeta {
  const rec = store.days[String(seed)];
  const puzzle = rec?.puzzle;
  const info =
    puzzle && isString(puzzle.title) && isNumber(puzzle.open)
      ? { title: puzzle.title, open: puzzle.open }
      : pickCombo(seed); // точных данных нет — дешёвый прогноз по seed
  const progress = rec?.progress;
  const status: DayStatus =
    progress && isArrayOf(progress.cells, isNumber)
      ? isBoolean(progress.won) && progress.won
        ? 'won'
        : 'started'
      : 'new';
  return { ...info, status };
}

function refreshSidebar(): void {
  for (const [seed, ui] of dayButtons) {
    const active = seed === currentSeed;
    ui.btn.classList.toggle('day--active', active);
    if (active) ui.btn.setAttribute('aria-current', 'true');
    else ui.btn.removeAttribute('aria-current');

    const { title, open, status } = dayMeta(seed);
    ui.sub.textContent = `${title} · ${open}`;
    ui.btn.classList.toggle('day--won', status === 'won');
    ui.btn.title =
      status === 'won' ? 'Решено' : status === 'started' ? 'Начато' : 'Ещё не открыто';
    ui.status.dataset.status = status;
    ui.status.textContent = status === 'won' ? '✓' : status === 'started' ? '●' : '';
  }
}

/* ---------- партия дня ---------- */

function applyDay(puzzle: GeneratedPuzzle, progress: GameProgress | null): void {
  currentSeed = puzzle.seed;
  current = puzzle;
  initial = puzzle.initial.flat();
  solution = puzzle.solution.flat();

  if (progress) {
    cells = [...progress.cells];
    hinted = new Set(progress.hinted);
    hints = progress.hints;
    won = progress.won;
    // Начальные цифры дня важнее сохранённого прогресса.
    for (let i = 0; i < TOTAL; i++) {
      if ((initial[i] ?? 0) !== 0) cells[i] = initial[i]!;
    }
  } else {
    cells = [...initial];
    hinted = new Set();
    hints = 0;
    won = false;
  }

  buildBoard();
  renderAllCells();
  updateMetaInfo();
  refreshSidebar();

  const dateStr = fullFmt.format(seedToDate(puzzle.seed));
  if (won) {
    setStatus(`${dateStr}: уровень «${puzzle.title}» решён 🎉`, 'success');
  } else if (progress) {
    setStatus(`${dateStr}: продолжаем с сохранённого прогресса.`, 'info');
  } else {
    setStatus(
      `${dateStr}: уровень «${puzzle.title}», открыто ${puzzle.open} клеток. Удачи!`,
      'info',
    );
  }
}

async function openDay(seed: number): Promise<void> {
  if (busy || seed === currentSeed) return;
  saveCurrentProgress();

  // Кэш: день уже генерировался
  const cached = getRecord(seed);
  if (cached.puzzle) {
    applyDay(cached.puzzle, cached.progress);
    return;
  }

  setBusy(true);
  setStatus('Генерируем поле дня…', 'info');
  try {
    const puzzle = await generateAsync(seed);
    cachePuzzle(puzzle);
    applyDay(puzzle, null);
  } catch {
    try {
      const puzzle = generatePuzzle(seed);
      cachePuzzle(puzzle);
      applyDay(puzzle, null);
    } catch (err) {
      setStatus(`Не удалось сгенерировать поле дня: ${String(err)}`, 'error');
    }
  } finally {
    setBusy(false);
  }
}

/* ---------- действия ---------- */

function doReset(): void {
  if (!current || busy) return;
  cells = [...initial];
  hinted = new Set();
  hints = 0;
  won = false;
  renderAllCells();
  saveCurrentProgress();
  refreshSidebar();
  setStatus('Поле сброшено к начальному состоянию.', 'info');
}

function doHint(): void {
  if (!current || busy) return;
  if (won) {
    setStatus('Головоломка уже решена.', 'success');
    return;
  }
  const candidates: number[] = [];
  for (let i = 0; i < TOTAL; i++) {
    if ((initial[i] ?? 0) === 0 && !hinted.has(i) && cells[i] !== solution[i]) candidates.push(i);
  }
  if (candidates.length === 0) {
    setStatus('Все клетки заполнены верно — нажмите «Проверить».', 'info');
    return;
  }
  const idx = candidates[Math.floor(Math.random() * candidates.length)]!;
  cells[idx] = solution[idx]!;
  hinted.add(idx);
  hints += 1;
  renderCell(idx);
  saveCurrentProgress();
  refreshSidebar();
  const row = Math.floor(idx / SIZE) + 1;
  const col = (idx % SIZE) + 1;
  setStatus(`Подсказка: число ${solution[idx]} стоит в ряду ${row}, колонке ${col}.`, 'info');
  focusCell(idx);
}

function doCheck(): void {
  if (!current || busy) return;
  if (won) {
    setStatus('Головоломка уже решена. 🎉', 'success');
    return;
  }
  let wrong = 0;
  let empty = 0;
  for (let i = 0; i < TOTAL; i++) {
    const v = cells[i] ?? 0;
    if (v === 0) {
      empty += 1;
      continue;
    }
    const input = inputs[i];
    if (!input) continue;
    if (v !== solution[i]) {
      wrong += 1;
      input.classList.add('cell--error');
    } else {
      input.classList.remove('cell--error');
    }
  }
  if (wrong === 0 && empty === 0) {
    won = true;
    renderAllCells();
    saveCurrentProgress();
    refreshSidebar();
    setStatus(`Верно! Игра дня решена 🎉 Уровень «${current.title}»`, 'success');
    return;
  }
  saveCurrentProgress();
  refreshSidebar();
  if (wrong > 0) {
    setStatus(`Ошибок: ${wrong} — клетки подсвечены красным. Пустых клеток: ${empty}.`, 'error');
  } else {
    setStatus(`Ошибок нет, но осталось заполнить клеток: ${empty}.`, 'info');
  }
}

/* ---------- DOM и события ---------- */

function buildShell(): void {
  app.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <h2 class="sidebar__title">Игры дня</h2>
        <div class="days" id="days"></div>
      </aside>
      <main class="game">
        <header class="game__header">
          <h1 class="game__title">Numbrik</h1>
          <p class="game__rules">
            Заполните поле ${SIZE}×${SIZE} числами от 1 до ${TOTAL}: каждое следующее число
            стоит рядом с предыдущим по горизонтали или вертикали. Новая игра появляется
            в полночь по вашему времени.
          </p>
        </header>
        <p class="meta" id="meta"></p>
        <div class="board" id="board"></div>
        <div class="controls">
          <button type="button" class="btn" id="btn-reset">Сбросить</button>
          <button type="button" class="btn" id="btn-hint">Подсказка</button>
          <button type="button" class="btn btn--primary" id="btn-check">Проверить</button>
        </div>
        <p class="status" id="status" role="status" aria-live="polite"></p>
      </main>
    </div>`;

  boardEl = qs<HTMLElement>('#board', app);
  metaEl = qs<HTMLElement>('#meta', app);
  statusEl = qs<HTMLElement>('#status', app);
  daysEl = qs<HTMLElement>('#days', app);

  controlBtns.length = 0;
  const resetBtn = qs<HTMLButtonElement>('#btn-reset', app);
  const hintBtn = qs<HTMLButtonElement>('#btn-hint', app);
  const checkBtn = qs<HTMLButtonElement>('#btn-check', app);
  controlBtns.push(resetBtn, hintBtn, checkBtn);
  resetBtn.addEventListener('click', doReset);
  hintBtn.addEventListener('click', doHint);
  checkBtn.addEventListener('click', doCheck);

  // TODO
  boardEl.addEventListener('input', (e) => {
    const input = e.target;
    if (!isInputElement(input) || !input.classList.contains('cell') || input.readOnly || busy) return;

    const idx = Number(input.dataset.index);
    const digits = input.value.replace(/\D/g, '').slice(0, 2);

    if (input.value !== digits) input.value = digits;
    input.classList.remove('cell--error');

    // TODO запись в cells и saveCurrentProgress нужно делать после потери фокуса (или по debounce)
    cells[idx] = digits === '' ? 0 : Number(digits);
    saveCurrentProgress();
    // TODO зачем обновлять sidebar после каждого ввода (проверить)
    refreshSidebar();
  });

  boardEl.addEventListener('focusin', (e) => {
    const input = e.target;
    // Клик по клетке выделяет число целиком: следующий ввод заменяет его.
    if (isInputElement(input) && input.classList.contains('cell') && !input.readOnly) input.select();
  });

  boardEl.addEventListener('keydown', (e) => {
    const input = e.target;
    if (!isInputElement(input) || !input.classList.contains('cell')) return;
    const idx = Number(input.dataset.index);
    const col = idx % SIZE;
    let next = -1;
    switch (e.key) {
      case 'ArrowLeft':
        next = col === 0 ? -1 : idx - 1;
        break;
      case 'ArrowRight':
        next = col === SIZE - 1 ? -1 : idx + 1;
        break;
      case 'ArrowUp':
        next = idx < SIZE ? -1 : idx - SIZE;
        break;
      case 'ArrowDown':
      case 'Enter':
        next = idx >= TOTAL - SIZE ? -1 : idx + SIZE;
        break;
      case 'Escape':
        input.blur();
        return;
      default:
        return;
    }
    e.preventDefault();
    focusCell(next);
  });
}

/* ---------- старт ---------- */

function boot(): void {
  store = loadStore();
  buildShell();
  const seeds = recentSeeds(DAYS_IN_LIST);
  pruneStore(seeds);
  buildSidebar(seeds);
  void openDay(seeds[0]!); // сегодняшняя игра
}

try {
  boot();
} catch (err) {
  app.innerHTML = `<p class="status status--error">Ошибка запуска: ${String(err)}</p>`;
}
