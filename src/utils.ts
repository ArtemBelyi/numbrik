import type { DailyStore, Difficulty } from "./types.ts";
import { DIFFICULTIES_LEVELS, SIZE, TOTAL } from "./consts.ts";
import { dailySeed } from "./generator.ts";

/* ---------- type guards ---------- */

export function isNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

export function isString(v: unknown): v is string {
    return typeof v === 'string';
}

export function isBoolean(v: unknown): v is boolean {
    return typeof v === 'boolean';
}

export function isDifficulty(v: unknown): v is Difficulty {
    return isString(v) && DIFFICULTIES_LEVELS.some((level) => level === v);
}

export function isObject(v: unknown): v is object {
    return typeof v === 'object' && v !== null;
}

export function isDailyStore(v: unknown): v is DailyStore {
    return isObject(v) && 'days' in v && isObject(v.days);
}

export function isCellValue(v: unknown): v is number {
    return isNumber(v) && v >= 0 && v <= TOTAL;
}

export function isHintIndex(v: unknown): v is number {
    return isNumber(v) && v >= 0 && v < TOTAL;
}

export function isArrayOf<T>(
    v: unknown,
    guard: (item: unknown) => item is T,
): v is T[] {
    return Array.isArray(v) && v.every(guard);
}

export function isGrid(v: unknown): v is number[][] {
    return (
        Array.isArray(v) &&
        v.length === SIZE &&
        v.every(
            (row: unknown) =>
                Array.isArray(row) &&
                row.length === SIZE &&
                row.every(isCellValue),
        )
    );
}

export function isInputElement(v: unknown): v is HTMLInputElement {
    return v instanceof HTMLInputElement;
}

/* ---------- DOM ---------- */

export function requireApp(): HTMLElement {
    const el = document.getElementById('app');
    if (!el) throw new Error('В index.html нет элемента #app');
    return el;
}

export function qs<T extends HTMLElement>(selector: string, root: ParentNode = document): T {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`нет элемента ${selector}`);
    return el;
}

/* ---------- даты ---------- */

/** Seed'ы последних count дней: сегодня первым, затем назад по дате. */
export function recentSeeds(count: number): number[] {
    const now = new Date();
    const seeds: number[] = [];
    for (let i = 0; i < count; i++) {
        seeds.push(dailySeed(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
    }
    return seeds;
}

export function seedToDate(seed: number): Date {
    const y = Math.floor(seed / 10000);
    const m = Math.floor(seed / 100) % 100;
    const d = seed % 100;
    return new Date(y, m - 1, d);
}

/* ---------- хранилище ---------- */

export function emptyStore(): DailyStore {
    return { days: {} };
}
