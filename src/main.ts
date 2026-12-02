import './styles.css';

/* ---------- данные ---------- */

/** Формат public/initial.json и public/solution.json: size строк по size чисел, 0 = пусто. */
interface PuzzleFile {
  size: number;
  grid: number[][];
}

/** Промежуточное решение игрока — JSON в localStorage. */
interface Progress {
  cells: number[];
  hinted: number[];
  hints: number;
  won: boolean;
}

const STORAGE_KEY = 'numbrik:progress:v1';

function requireApp(): HTMLElement {
  const el = document.getElementById('app');
  if (!el) throw new Error('В index.html нет элемента #app');
  return el;
}

const app: HTMLElement = requireApp();

let size = 9;
let total = 81;
let initial: number[] = [];
let solution: number[] = [];

// Текущее состояние партии.
let cells: number[] = [];
let hinted = new Set<number>();
let hints = 0;
let won = false;

// DOM.
const inputs: HTMLInputElement[] = [];
let boardEl: HTMLElement;
let counterEl: HTMLElement;
let statusEl: HTMLElement;

async function loadPuzzle(url: string): Promise<PuzzleFile> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`не удалось загрузить ${url}: ${res.status}`);
  return (await res.json()) as PuzzleFile;
}

/* ---------- localStorage ---------- */

function saveProgress(): void {
  const data: Progress = { cells, hinted: [...hinted], hints, won };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // приватный режим / переполнение — играем без сохранения
  }
}

function loadProgress(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as Partial<Progress>;
    if (!Array.isArray(data.cells) || data.cells.length !== total) return false;
    cells = data.cells.map((v) => (typeof v === 'number' && v >= 0 && v <= total ? v : 0));
    hinted = new Set(
      Array.isArray(data.hinted)
        ? data.hinted.filter((v): v is number => typeof v === 'number' && v >= 0 && v < total)
        : [],
    );
    hints = typeof data.hints === 'number' ? data.hints : 0;
    won = data.won === true;
    return true;
  } catch {
    return false;
  }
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
  for (let i = 0; i < total; i++) renderCell(i);
  boardEl.classList.toggle('board--won', won);
  updateCounter();
}

function updateCounter(): void {
  const filled = cells.filter((v) => v !== 0).length;
  counterEl.textContent = `Заполнено: ${filled} / ${total} · Подсказок: ${hints}`;
}

function setStatus(message: string, kind: 'info' | 'error' | 'success'): void {
  statusEl.textContent = message;
  statusEl.className = `status status--${kind}`;
}

function focusCell(i: number): void {
  if (i >= 0 && i < total) inputs[i]?.focus();
}

/* ---------- действия ---------- */

function doReset(): void {
  cells = [...initial];
  hinted = new Set();
  hints = 0;
  won = false;
  renderAll();
  saveProgress();
  setStatus('Поле сброшено к начальному состоянию.', 'info');
}

function doHint(): void {
  if (won) {
    setStatus('Головоломка уже решена — нажмите «Сбросить», чтобы сыграть ещё.', 'success');
    return;
  }
  const rows: number[] = [];
  for (let i = 0; i < total; i++) {
    if ((initial[i] ?? 0) === 0 && !hinted.has(i) && cells[i] !== solution[i]) rows.push(i);
  }
  if (rows.length === 0) {
    setStatus('Все клетки заполнены верно — нажмите «Проверить».', 'info');
    return;
  }
  const idx = rows[Math.floor(Math.random() * rows.length)]!;
  cells[idx] = solution[idx]!;
  hinted.add(idx);
  hints += 1;
  renderCell(idx);
  updateCounter();
  saveProgress();
  const row = Math.floor(idx / size) + 1;
  const col = (idx % size) + 1;
  setStatus(`Подсказка: число ${solution[idx]} стоит в ряду ${row}, колонке ${col}.`, 'info');
  focusCell(idx);
}

function doCheck(): void {
  if (won) {
    setStatus('Головоломка уже решена. 🎉', 'success');
    return;
  }
  let wrong = 0;
  let empty = 0;
  for (let i = 0; i < total; i++) {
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
    saveProgress();
    setStatus('Верно! Головоломка решена 🎉', 'success');
    return;
  }
  saveProgress();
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

function buildDom(): void {
  app.innerHTML = `
    <main class="game">
      <header class="game__header">
        <h1 class="game__title">Numbrik</h1>
        <p class="game__rules">
          Заполните поле ${size}×${size} числами от 1 до ${total} так, чтобы каждое следующее
          число стояло рядом с предыдущим по горизонтали или вертикали.
        </p>
      </header>
      <div class="board" id="board" style="--n: ${size}"></div>
      <div class="controls">
        <button type="button" class="btn" id="btn-reset">Сбросить</button>
        <button type="button" class="btn" id="btn-hint">Подсказка</button>
        <button type="button" class="btn btn--primary" id="btn-check">Проверить</button>
      </div>
      <p class="counter" id="counter"></p>
      <p class="status" id="status" role="status" aria-live="polite"></p>
    </main>`;

  boardEl = qs<HTMLElement>('#board');
  counterEl = qs<HTMLElement>('#counter');
  statusEl = qs<HTMLElement>('#status');

  for (let i = 0; i < total; i++) {
    const input = document.createElement('input');
    input.className = 'cell';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 2;
    input.dataset.index = String(i);
    const row = Math.floor(i / size) + 1;
    const col = (i % size) + 1;
    input.setAttribute('aria-label', `Ряд ${row}, колонка ${col}`);
    boardEl.appendChild(input);
    inputs.push(input);
  }

  qs<HTMLButtonElement>('#btn-reset').addEventListener('click', doReset);
  qs<HTMLButtonElement>('#btn-hint').addEventListener('click', doHint);
  qs<HTMLButtonElement>('#btn-check').addEventListener('click', doCheck);

  boardEl.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.classList?.contains('cell') || input.readOnly) return;
    const idx = Number(input.dataset.index);
    const digits = input.value.replace(/\D/g, '').slice(0, 2);
    if (input.value !== digits) input.value = digits;
    cells[idx] = digits === '' ? 0 : Number(digits);
    input.classList.remove('cell--error');
    updateCounter();
    saveProgress();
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
    const atRowEdge = idx % size;
    let next = -1;
    switch (e.key) {
      case 'ArrowLeft':
        next = atRowEdge === 0 ? -1 : idx - 1;
        break;
      case 'ArrowRight':
        next = atRowEdge === size - 1 ? -1 : idx + 1;
        break;
      case 'ArrowUp':
        next = idx < size ? -1 : idx - size;
        break;
      case 'ArrowDown':
      case 'Enter':
        next = idx >= total - size ? -1 : idx + size;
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

async function boot(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const [initialFile, solutionFile] = await Promise.all([
    loadPuzzle(`${base}initial.json`),
    loadPuzzle(`${base}solution.json`),
  ]);
  size = initialFile.size;
  total = size * size;
  initial = initialFile.grid.flat();
  solution = solutionFile.grid.flat();
  if (initial.length !== total || solution.length !== total) {
    throw new Error('initial.json и solution.json должны содержать size × size чисел');
  }

  const restored = loadProgress();
  if (!restored) cells = [...initial];
  // Подсказки из initial.json всегда важнее сохранённого прогресса.
  for (let i = 0; i < total; i++) {
    if ((initial[i] ?? 0) !== 0) cells[i] = initial[i]!;
  }

  buildDom();
  renderAll();

  if (won) {
    setStatus('Головоломка решена 🎉 Нажмите «Сбросить», чтобы сыграть ещё раз.', 'success');
  } else if (restored) {
    setStatus('Продолжаем с сохранённого прогресса.', 'info');
  } else {
    setStatus('Удачи! Начните с клетки рядом с единицей.', 'info');
  }
}

boot().catch((err: unknown) => {
  app.innerHTML = `<p class="status status--error">Ошибка загрузки: ${String(err)}</p>`;
});
