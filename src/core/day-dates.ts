/** Локальная дата в формате YYYYMMDD. */
export function dailySeed(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

export function recentSeeds(count: number, today = new Date()): number[] {
  const seeds: number[] = [];
  for (let i = 0; i < count; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    seeds.push(dailySeed(date));
  }
  return seeds;
}

export function seedToDate(seed: number): Date {
  const year = Math.floor(seed / 10000);
  const month = Math.floor(seed / 100) % 100;
  const day = seed % 100;
  return new Date(year, month - 1, day);
}

export function isDaySeed(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 10000101 || value > 99991231) return false;
  const year = Math.floor(value / 10000);
  const month = Math.floor(value / 100) % 100;
  const day = value % 100;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
