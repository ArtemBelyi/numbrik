import './styles.css';
import { SIZE, dailySeed, generatePuzzle, pickCombo } from './generator.ts';
import type { GeneratedPuzzle } from './generator.ts';
import GeneratorWorker from './generator.worker.ts?worker';
import type { WorkerRequest, WorkerResponse } from './generator.worker.ts';

/* ---------- данные ---------- */

interface GameProgress {
  cells: number[];
  hinted: number[];
  hints: number;
  won: boolean;
}

/** День в хранилище: закэшированное поле (мгновенное повторное открытие) + прогресс. */
interface DayRecord {
  puzzle: GeneratedPuzzle;
  progress: GameProgress | null;
}

interface DailyStore {
  /** Версия схемы/алгоритма: при несовпадении кэш сбрасывается. */
  version: number;
  days: Record<string, DayRecord>;
}

const STORAGE_KEY = 'numbrik:daily:v2';
const STORE_VERSION = 1;
const OLD_STORAGE_KEYS = [
  'numbrik:progress:v1',
  'numbrik:progress:v2',
  'numbrik:game:v3',
  'numbrik:daily:v1',
];
const TOTAL = SIZE * SIZE;
const DAYS_IN_LIST = 14;

function requireApp(): HTMLElement {
  const el = document.getElementById('app');
  if (!el) throw new Error('В index.html нет элемента #app');
  return el;
}

const app: HTMLElement = requireApp();

let store: DailyStore = { version: STORE_VERSION, days: {} };
let currentSeed = 0;
let current: GeneratedPuzzle | null = null;
let initial: number[] = [];
let solution: number[] = [];
let busy = false;

// Текущее состояние партии.
let cells: number[] = [];
let hinted = new Set<number>();
let hints = 0;
let won = false;

// DOM.
interface DayUi {
  btn: HTMLButtonElement;
  sub: HTMLElement;
  status: HTMLElement;
}

const inputs: HTMLInputElement[] = [];
const dayButtons = new Map<number, DayUi>();
const controlBtns: HTMLButtonElement[] = [];
let boardEl: HTMLElement;
let metaEl: HTMLElement;
let counterEl: HTMLElement;
let statusEl: HTMLElement;
let daysEl: HTMLElement;

/* ---------- даты ---------- */

/** Seed'ы последних count дней: сегодня первым, затем назад по дате. */
function recentSeeds(count: number): number[] {
  const now = new Date();
  const seeds: number[] = [];
  for (let i = 0; i < count; i++) {
    seeds.push(dailySeed(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  }
  return seeds;
}

function seedToDate(seed: number): Date {
  const y = Math.floor(seed / 10000);
  const m = Math.floor(seed / 100) % 100;
  const d = seed % 100;
  return new Date(y, m - 1, d);
}

const dayFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('ru', { weekday: 'short' });
const fullFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- localStorage ---------- */

function emptyStore(): DailyStore {
  return { version: STORE_VERSION, days: {} };
}

function loadStore(): DailyStore {
  try {
    for (const key of OLD_STORAGE_KEYS) localStorage.removeItem(key);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return emptyStore();
    const s = data as Partial<DailyStore>;
    // Другая версия схемы/алгоритма — кэш недействителен.
    if (s.version !== STORE_VERSION || typeof s.days !== 'object' || s.days === null) {
      return emptyStore();
    }
    return { version: STORE_VERSION, days: s.days as Record<string, DayRecord> };
  } catch {
    return emptyStore();
  }
}

function saveStore(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // приватный режим / переполнение — играем без сохранения
  }
}

function isGrid(v: unknown): v is number[][] {
  return (
    Array.isArray(v) &&
    v.length === SIZE &&
    v.every(
      (row) =>
        Array.isArray(row) &&
        row.length === SIZE &&
        row.every((x) => typeof x === 'number' && Number.isFinite(x)),
    )
  );
}

function sanitizePuzzle(raw: unknown): GeneratedPuzzle | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Partial<GeneratedPuzzle>;
  if (typeof p.seed !== 'number' || typeof p.open !== 'number' || p.size !== SIZE) return null;
  if (p.difficulty !== 'easy' && p.difficulty !== 'medium' && p.difficulty !== 'hard') return null;
  if (!isGrid(p.initial) || !isGrid(p.solution)) return null;
  return {
    seed: p.seed,
    difficulty: p.difficulty,
    title: typeof p.title === 'string' ? p.title : '',
    maskIndex: typeof p.maskIndex === 'number' ? p.maskIndex : 0,
    size: SIZE,
    open: p.open,
    attempts: typeof p.attempts === 'number' ? p.attempts : 0,
    initial: p.initial,
    solution: p.solution,
  };
}

function sanitizeProgress(raw: unknown): GameProgress | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Partial<GameProgress>;
  if (!Array.isArray(p.cells) || p.cells.length !== TOTAL) return null;
  return {
    cells: p.cells.map((v) => (typeof v === 'number' && v >= 0 && v <= TOTAL ? v : 0)),
    hinted: Array.isArray(p.hinted)
      ? p.hinted.filter((v): v is number => typeof v === 'number' && v >= 0 && v < TOTAL)
      : [],
    hints: typeof p.hints === 'number' ? p.hints : 0,
    won: p.won === true,
  };
}

function getRecord(seed: number): { puzzle: GeneratedPuzzle | null; progress: GameProgress | null } {
  const rec = store.days[String(seed)] as Partial<DayRecord> | undefined;
  if (!rec) return { puzzle: null, progress: null };
  return { puzzle: sanitizePuzzle(rec.puzzle), progress: sanitizeProgress(rec.progress) };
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
  store.days[String(puzzle.seed)] = { puzzle, progress: null };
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

function renderAll(): void {
  for (let i = 0; i < TOTAL; i++) renderCell(i);
  boardEl.classList.toggle('board--won', won);
  updateCounter();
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

function updateMeta(): void {
  if (!current) return;
  metaEl.textContent =
    `${fullFmt.format(seedToDate(currentSeed))} · уровень «${current.title}» · ` +
    `открыто ${current.open} из ${TOTAL}`;
}

function updateCounter(): void {
  const filled = cells.filter((v) => v !== 0).length;
  counterEl.textContent = `Заполнено: ${filled} / ${TOTAL} · Подсказок: ${hints}`;
}

function setStatus(message: string, kind: 'info' | 'error' | 'success'): void {
  statusEl.textContent = message;
  statusEl.className = `status status--${kind}`;
}

function focusCell(i: number): void {
  if (i >= 0 && i < TOTAL) inputs[i]?.focus();
}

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

    const statusEl = document.createElement('span');
    statusEl.className = 'day__status';

    btn.append(text, statusEl);
    btn.addEventListener('click', () => void openDay(seed));
    daysEl.appendChild(btn);
    dayButtons.set(seed, { btn, sub: subEl, status: statusEl });
  }
  refreshSidebar();
}

/**
 * Лёгкое чтение записи дня без тяжёлой валидации кэша — вызывается часто
 * (в том числе на каждый ввод), поэтому никаких sanitize/querySelector.
 */
function dayMeta(seed: number): { title: string; open: number; status: 'won' | 'started' | 'new' } {
  const rec = store.days[String(seed)] as Partial<DayRecord> | undefined;
  const puzzle = rec?.puzzle;
  const info =
    puzzle && typeof puzzle.title === 'string' && typeof puzzle.open === 'number'
      ? { title: puzzle.title, open: puzzle.open }
      : pickCombo(seed); // точных данных нет — дешёвый прогноз по seed
  const progress = rec?.progress;
  const status: 'won' | 'started' | 'new' =
    progress && Array.isArray(progress.cells)
      ? progress.won === true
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
  renderAll();
  updateMeta();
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
  renderAll();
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
  updateCounter();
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
    renderAll();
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

function qs<T extends HTMLElement>(selector: string): T {
  const el = app.querySelector<T>(selector);
  if (!el) throw new Error(`нет элемента ${selector}`);
  return el;
}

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
        <p class="counter" id="counter"></p>
        <p class="status" id="status" role="status" aria-live="polite"></p>
      </main>
    </div>`;

  boardEl = qs<HTMLElement>('#board');
  metaEl = qs<HTMLElement>('#meta');
  counterEl = qs<HTMLElement>('#counter');
  statusEl = qs<HTMLElement>('#status');
  daysEl = qs<HTMLElement>('#days');

  controlBtns.length = 0;
  const resetBtn = qs<HTMLButtonElement>('#btn-reset');
  const hintBtn = qs<HTMLButtonElement>('#btn-hint');
  const checkBtn = qs<HTMLButtonElement>('#btn-check');
  controlBtns.push(resetBtn, hintBtn, checkBtn);
  resetBtn.addEventListener('click', doReset);
  hintBtn.addEventListener('click', doHint);
  checkBtn.addEventListener('click', doCheck);

  boardEl.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.classList?.contains('cell') || input.readOnly || busy) return;
    const idx = Number(input.dataset.index);
    const digits = input.value.replace(/\D/g, '').slice(0, 2);
    if (input.value !== digits) input.value = digits;
    cells[idx] = digits === '' ? 0 : Number(digits);
    input.classList.remove('cell--error');
    updateCounter();
    saveCurrentProgress();
    refreshSidebar();
  });

  boardEl.addEventListener('focusin', (e) => {
    const input = e.target as HTMLInputElement;
    // Клик по клетке выделяет число целиком: следующий ввод заменяет его.
    if (input.classList?.contains('cell') && !input.readOnly) input.select();
  });

  boardEl.addEventListener('keydown', (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.classList?.contains('cell')) return;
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
  buildSidebar(seeds);
  void openDay(seeds[0]!); // сегодняшняя игра
}

try {
  boot();
} catch (err) {
  app.innerHTML = `<p class="status status--error">Ошибка запуска: ${String(err)}</p>`;
}
