import './styles.css';
import playIcon from './assets/svg/play.svg';
import pauseIcon from './assets/svg/pause.svg';
import resetIcon from './assets/svg/refresh.svg';
import hintIcon from './assets/svg/bulb.svg';
import acceptIcon from './assets/svg/done.svg';
import arrowUpIcon from './assets/svg/arrowUp.svg';
import arrowDownIcon from './assets/svg/arrowDown.svg';
import { requestPuzzle } from './generator-client.ts';
import { formatGameTime, GameClock } from './game-clock.ts';
import { createIconButton } from './icon-button.ts';
import { createDayButton } from './day-button.ts';
import { createDayStorage } from './day-storage.ts';
import { recentSeeds, seedToDate } from './day-dates.ts';
import { requireElement } from './dom.ts';
import { cellPosition, checkBoard, formatCellValue, hasSavedProgress, isCellValue, progressStatus } from './game-rules.ts';
import { DAYS_IN_LIST, SIZE, TOTAL } from './consts.ts';
import type { DayMeta, GeneratedPuzzle, GameProgress, StatusKind } from './types.ts';

const app = requireElement('#app');

let storage: ReturnType<typeof createDayStorage>;
let current: GeneratedPuzzle | null = null;
let initial: number[] = [];
let solution: number[] = [];
let busy = false;
let todaySeed = 0;

// Текущее состояние.
let cells: number[] = [];
let hinted = new Set<number>();
let phase: 'ready' | 'playing' | 'paused' | 'won' = 'ready';
const clock = new GameClock();
let clockTick: number | undefined;

// DOM.
const inputs: HTMLInputElement[] = [];
const dayButtons = new Map<number, ReturnType<typeof createDayButton>>();
let boardEl: HTMLElement;
let coverEl: HTMLElement;
let clockEl: HTMLElement;
let coverButton: ReturnType<typeof createIconButton>;
let toggleButton: ReturnType<typeof createIconButton>;
let resetButton: HTMLButtonElement;
let hintButton: HTMLButtonElement;
let acceptButton: HTMLButtonElement;
let metaEl: HTMLElement;
let statusEl: HTMLElement;
let storageNoticeEl: HTMLElement;
let daysEl: HTMLElement;
let scrollBackButton: HTMLButtonElement;
let scrollForwardButton: HTMLButtonElement;

/* ---------- даты ---------- */

const dayFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('ru', { weekday: 'short' });
const fullFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- сохранение партии ---------- */

const SAVE_DELAY_MS = 250;
let progressTimer: number | undefined;

function saveCurrentProgress(): void {
  window.clearTimeout(progressTimer);
  progressTimer = undefined;
  if (!current) return;

  const progress: GameProgress = {
    cells: [...cells],
    hinted: [...hinted],
    won: phase === 'won',
    elapsedMs: Math.floor(clock.elapsedMs),
  };
  storage.save(current, hasSavedProgress(initial, progress) ? progress : null);
}

function progressChanged(immediate = false): void {
  if (!current) return;
  if (immediate) {
    saveCurrentProgress();
  } else {
    window.clearTimeout(progressTimer);
    progressTimer = window.setTimeout(saveCurrentProgress, SAVE_DELAY_MS);
  }
  const button = dayButtons.get(current.seed);
  const status = progressStatus(initial, cells, phase === 'won');
  if (button && button.status !== status) button.render({ info: current, status }, true);
}

/* ---------- отрисовка ---------- */

function renderCell(i: number): void {
  const input = inputs[i];
  if (!input) return;

  input.value = formatCellValue(cells[i] ?? 0);
  input.classList.remove('cell--error');
  const given = (initial[i] ?? 0) !== 0;
  const isHint = hinted.has(i);
  input.classList.toggle('cell--given', given);
  input.classList.toggle('cell--hint', isHint);
  input.readOnly = given || isHint || phase === 'won';
}

function renderAllCells(): void {
  for (let i = 0; i < TOTAL; i++) renderCell(i);
  boardEl.classList.toggle('board--won', phase === 'won');
}

function buildBoard(): void {
  boardEl.replaceChildren();
  inputs.length = 0;
  for (let i = 0; i < TOTAL; i++) {
    const input = document.createElement('input');
    input.className = 'cell';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 2;
    input.dataset.index = String(i);
    const { row, col } = cellPosition(i);
    input.setAttribute('aria-label', `Ряд ${row}, колонка ${col}`);
    boardEl.appendChild(input);
    inputs.push(input);
  }
}

function setStatus(message: string, kind: StatusKind): void {
  statusEl.textContent = message;
  statusEl.className = kind === 'info' ? 'status' : `status status--${kind}`;
}

function focusCell(i: number): void {
  inputs[i]?.focus();
}

function setBusy(on: boolean): void {
  busy = on;
  boardEl.setAttribute('aria-busy', String(on));
  for (const { element } of dayButtons.values()) element.disabled = on;
  renderGameControls();
}

function renderClock(): void {
  const text = formatGameTime(clock.elapsedMs);
  if (clockEl.textContent !== text) clockEl.textContent = text;
}

function renderGameControls(): void {
  const fieldVisible = !busy && current !== null && (phase === 'playing' || phase === 'won');
  const playing = !busy && current !== null && phase === 'playing';
  const canStart = !busy && current !== null && (phase === 'ready' || phase === 'paused');
  const startLabel = phase === 'paused' ? 'Продолжить' : 'Начать';
  coverEl.hidden = fieldVisible;
  boardEl.inert = !fieldVisible;
  coverButton.element.hidden = !canStart;
  coverButton.setAppearance(playIcon, startLabel);
  toggleButton.setAppearance(playing ? pauseIcon : playIcon, playing ? 'Пауза' : startLabel);
  toggleButton.element.disabled = !playing && !canStart;
  resetButton.disabled = busy || !current || phase === 'ready';
  hintButton.disabled = !playing;
  acceptButton.disabled = !playing;
  renderClock();
}

function stopClock(): void {
  clock.pause();
  window.clearInterval(clockTick);
  clockTick = undefined;
}

/* ---------- панель дней ---------- */

function daysAreHorizontal(): boolean {
  return getComputedStyle(daysEl).flexDirection === 'row';
}

function updateDayScrollButtons(): void {
  const horizontal = daysAreHorizontal();
  const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = daysEl;
  const position = horizontal ? scrollLeft : scrollTop;
  const limit = horizontal ? scrollWidth - clientWidth : scrollHeight - clientHeight;
  scrollBackButton.disabled = position <= 1;
  scrollForwardButton.disabled = position >= limit - 1;
}

function scrollDays(direction: -1 | 1): void {
  if (daysAreHorizontal()) {
    daysEl.scrollBy({ left: direction * Math.floor(daysEl.clientWidth * 0.8) });
  } else {
    daysEl.scrollBy({ top: direction * Math.floor(daysEl.clientHeight * 0.8) });
  }
}

function buildDayScrollControls(): void {
  scrollBackButton = createIconButton({
    icon: arrowUpIcon, label: 'Более недавние дни', iconOnly: true, onClick: () => scrollDays(-1),
  }).element;
  scrollForwardButton = createIconButton({
    icon: arrowDownIcon, label: 'Более ранние дни', iconOnly: true, onClick: () => scrollDays(1),
  }).element;
  for (const button of [scrollBackButton, scrollForwardButton]) {
    button.classList.add('sidebar__scroll');
    button.setAttribute('aria-controls', daysEl.id);
  }
  daysEl.before(scrollBackButton);
  daysEl.after(scrollForwardButton);
  daysEl.addEventListener('scroll', updateDayScrollButtons, { passive: true });
  new ResizeObserver(updateDayScrollButtons).observe(daysEl);
  updateDayScrollButtons();
}

function buildSidebar(seeds: number[]): void {
  daysEl.replaceChildren();
  daysEl.scrollLeft = 0;
  daysEl.scrollTop = 0;
  dayButtons.clear();
  const [firstSeed] = seeds;
  for (const seed of seeds) {
    const date = seedToDate(seed);
    const label = seed === firstSeed ? 'Сегодня' : `${dayFmt.format(date)}, ${weekdayFmt.format(date)}`;
    const button = createDayButton({ seed, label, onClick: () => void openDay(seed) });
    daysEl.appendChild(button.element);
    dayButtons.set(seed, button);
  }
  refreshSidebar();
  updateDayScrollButtons();
}

function dayMeta(seed: number): DayMeta {
  if (current?.seed === seed) {
    return { info: current, status: progressStatus(initial, cells, phase === 'won') };
  }
  const record = storage.read(seed);
  if (!record) return { info: null, status: 'new' };
  const { puzzle, progress } = record;
  return {
    info: puzzle,
    status: progress
      ? progressStatus(puzzle.initial.flat(), progress.cells, progress.won)
      : 'new',
  };
}

function refreshSidebar(): void {
  for (const [seed, button] of dayButtons) button.render(dayMeta(seed), seed === current?.seed);
}

/* ---------- партия дня ---------- */

function applyDay(puzzle: GeneratedPuzzle, progress: GameProgress | null): void {
  current = puzzle;
  initial = puzzle.initial.flat();
  solution = puzzle.solution.flat();
  phase = progress?.won ? 'won' : progress ? 'paused' : 'ready';
  clock.reset(progress?.elapsedMs ?? 0);

  // Начальные цифры дня важнее сохранённого прогресса.
  cells = initial.map((given, i) => given || progress?.cells[i] || 0);
  hinted = new Set(progress?.hinted);

  buildBoard();
  renderAllCells();
  renderGameControls();
  refreshSidebar();

  const dateStr = fullFmt.format(seedToDate(puzzle.seed));
  metaEl.textContent =
    `${dateStr} · уровень «${puzzle.title}» · открыто ${puzzle.open} из ${TOTAL}`;
  if (phase === 'won') {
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
  if (busy || seed === current?.seed) return;
  pauseGame();

  // Кэш: день уже генерировался
  const cached = storage.read(seed);
  if (cached) {
    applyDay(cached.puzzle, cached.progress);
    return;
  }

  setBusy(true);
  setStatus('Генерируем поле дня…', 'info');
  try {
    const puzzle = await requestPuzzle(seed);
    storage.save(puzzle, null);
    applyDay(puzzle, null);
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Не удалось открыть день.', 'error');
  } finally {
    setBusy(false);
    refreshCalendar();
  }
}

/* ---------- действия ---------- */

function startGame(): void {
  if (!current || busy || (phase !== 'ready' && phase !== 'paused')) return;
  phase = 'playing';
  clock.start();
  clockTick = window.setInterval(renderClock, 250);
  renderGameControls();
}

function pauseGame(): void {
  if (phase !== 'playing') return;
  stopClock();
  phase = 'paused';
  renderGameControls();
  progressChanged(true);
}

function toggleGame(): void {
  if (phase === 'playing') pauseGame();
  else startGame();
}

function doReset(): void {
  if (!current || busy) return;
  stopClock();
  clock.reset();
  phase = 'ready';
  cells = [...initial];
  hinted = new Set();
  renderAllCells();
  renderGameControls();
  progressChanged(true);
  setStatus('Поле сброшено к начальному состоянию.', 'info');
  coverButton.element.focus();
}

function doHint(): void {
  if (!current || busy || phase !== 'playing') return;
  const candidates: number[] = [];
  for (let i = 0; i < TOTAL; i++) {
    if ((initial[i] ?? 0) === 0 && !hinted.has(i) && cells[i] !== solution[i]) candidates.push(i);
  }
  if (candidates.length === 0) {
    setStatus('Все клетки заполнены верно — нажмите «Принять».', 'info');
    return;
  }
  const idx = candidates[Math.floor(Math.random() * candidates.length)]!;
  const value = solution[idx]!;
  cells[idx] = value;
  hinted.add(idx);
  renderCell(idx);
  progressChanged(true);
  const { row, col } = cellPosition(idx);
  setStatus(`Подсказка: число ${value} стоит в ряду ${row}, колонке ${col}.`, 'info');
  focusCell(idx);
}

function doCheck(): void {
  if (!current || busy || phase !== 'playing') return;
  const { mistakes, empty } = checkBoard(cells, solution);
  const wrong = mistakes.length;
  if (wrong === 0 && empty === 0) {
    stopClock();
    phase = 'won';
    renderAllCells();
    renderGameControls();
    progressChanged(true);
    setStatus(`Верно! Игра дня решена 🎉 Уровень «${current.title}»`, 'success');
    return;
  }
  const invalidCells = new Set(mistakes);
  inputs.forEach((input, i) => input.classList.toggle('cell--error', invalidCells.has(i)));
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
      <header class="game__header">
        <h1 class="game__title">Numbrik</h1>
      </header>
      <aside class="sidebar" aria-labelledby="days-title">
        <h2 class="sidebar__title" id="days-title">Игры дня</h2>
        <div class="days" id="days"></div>
      </aside>
      <main class="game">
        <section class="game__play" aria-label="Игровое поле">
          <header class="play-header">
            <p class="meta" id="meta"></p>
            <div class="counter" id="clock" role="timer" aria-label="Время игры">00:00</div>
          </header>
          <div class="board-frame">
            <div class="board" id="board" inert></div>
            <div class="board-cover" id="board-cover"></div>
          </div>
          <footer class="play-footer">
            <div class="controls" id="controls" role="group" aria-label="Управление игрой"></div>
          </footer>
        </section>
        <div class="game__messages">
          <p class="status" id="status" role="status" aria-live="polite"></p>
          <p class="status status--error" id="storage-notice" role="status" hidden>
            Прогресс не сохранится, если закрыть или перезагрузить страницу.
          </p>
        </div>
      </main>
    </div>`;

  boardEl = requireElement('#board', app);
  boardEl.style.setProperty('--n', String(SIZE));
  coverEl = requireElement('#board-cover', app);
  clockEl = requireElement('#clock', app);
  metaEl = requireElement('#meta', app);
  statusEl = requireElement('#status', app);
  storageNoticeEl = requireElement('#storage-notice', app);
  daysEl = requireElement('#days', app);
  buildDayScrollControls();

  coverButton = createIconButton({ icon: playIcon, label: 'Начать', onClick: startGame, primary: true });
  coverEl.append(coverButton.element);
  toggleButton = createIconButton({ icon: playIcon, label: 'Начать', onClick: toggleGame, iconOnly: true });
  resetButton = createIconButton({ icon: resetIcon, label: 'Сбросить', onClick: doReset, iconOnly: true }).element;
  hintButton = createIconButton({ icon: hintIcon, label: 'Подсказка', onClick: doHint, iconOnly: true }).element;
  acceptButton = createIconButton({
    icon: acceptIcon,
    label: 'Принять',
    onClick: doCheck,
    iconOnly: true,
    primary: true,
  }).element;
  requireElement('#controls', app).append(toggleButton.element, resetButton, hintButton, acceptButton);
  renderGameControls();

  boardEl.addEventListener('input', onCellInput);
  boardEl.addEventListener('focusin', onCellFocus);
  boardEl.addEventListener('keydown', onCellKeyDown);
}

function isBoardCell(target: EventTarget | null): target is HTMLInputElement {
  return target instanceof HTMLInputElement && target.classList.contains('cell');
}

const RANGE_MESSAGE = `Введите число от 1 до ${TOTAL}.`;

function onCellInput({ target }: Event): void {
  if (!isBoardCell(target) || target.readOnly || busy || phase !== 'playing') return;

  const index = Number(target.dataset.index);
  const previous = cells[index] ?? 0;
  const value = Number(target.value.replace(/\D/g, '').slice(0, target.maxLength));

  if (!isCellValue(value)) {
    target.value = formatCellValue(previous);
    setStatus(RANGE_MESSAGE, 'error');
    return;
  }

  const display = formatCellValue(value);
  if (target.value !== display) target.value = display;
  if (statusEl.textContent === RANGE_MESSAGE) setStatus('', 'info');
  if (value === previous) return;

  target.classList.remove('cell--error');
  cells[index] = value;
  progressChanged();
}

function onCellFocus({ target }: FocusEvent): void {
  if (isBoardCell(target) && !target.readOnly) target.select();
}

function onCellKeyDown(event: KeyboardEvent): void {
  const { target, key } = event;
  if (!isBoardCell(target)) return;
  const index = Number(target.dataset.index);
  const col = index % SIZE;
  let next: number;
  switch (key) {
    case 'ArrowLeft':
      next = col === 0 ? -1 : index - 1;
      break;
    case 'ArrowRight':
      next = col === SIZE - 1 ? -1 : index + 1;
      break;
    case 'ArrowUp':
      next = index - SIZE;
      break;
    case 'ArrowDown':
    case 'Enter':
      next = index + SIZE;
      break;
    case 'Escape':
      target.blur();
      return;
    default:
      return;
  }
  event.preventDefault();
  focusCell(next);
}

/* ---------- старт ---------- */

function refreshCalendar(): void {
  if (busy) return;
  const seeds = recentSeeds(DAYS_IN_LIST);
  const [nextToday] = seeds;
  if (nextToday === undefined || nextToday === todaySeed) return;

  todaySeed = nextToday;
  storage.prune(seeds.at(-1) ?? nextToday);
  buildSidebar(seeds);
  if (!current || !dayButtons.has(current.seed)) void openDay(todaySeed);
}

function boot(): void {
  buildShell();
  storage = createDayStorage(() => window.localStorage, (unavailable) => {
    storageNoticeEl.hidden = !unavailable;
  });
  refreshCalendar();
}

try {
  boot();
} catch (err) {
  const message = document.createElement('p');
  message.className = 'status status--error';
  message.textContent = `Ошибка запуска: ${String(err)}`;
  app.replaceChildren(message);
}

// TODO сделать визуальный эффект змейки повсему полю в случае правильного финального решения после нажатия на кнопку "Принять"
