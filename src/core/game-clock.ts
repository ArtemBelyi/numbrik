export class GameClock {
  private accumulatedMs = 0;
  private startedAt: number | null = null;
  private readonly now: () => number;

  constructor(now = () => performance.now()) {
    this.now = now;
  }

  get elapsedMs(): number {
    return this.accumulatedMs + (this.startedAt === null ? 0 : this.now() - this.startedAt);
  }

  start(): void {
    this.startedAt ??= this.now();
  }

  pause(): void {
    this.accumulatedMs = this.elapsedMs;
    this.startedAt = null;
  }

  reset(elapsedMs = 0): void {
    this.accumulatedMs = elapsedMs;
    this.startedAt = null;
  }
}

export function formatGameTime(elapsedMs: number): string {
  const seconds = Math.floor(elapsedMs / 1000);
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
