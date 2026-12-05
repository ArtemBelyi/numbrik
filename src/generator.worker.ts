// Воркер генерации: тяжёлый подбор поля выполняется вне основного потока,
// чтобы интерфейс не блокировался даже в редком худшем случае.
import { generatePuzzle } from './generator.ts';
import type { GeneratedPuzzle } from './generator.ts';

export interface WorkerRequest {
  seed: number;
}

export type WorkerResponse =
  | { seed: number; ok: true; puzzle: GeneratedPuzzle }
  | { seed: number; ok: false; error: string };

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

ctx.onmessage = (e) => {
  const seed = e.data.seed;
  try {
    ctx.postMessage({ seed, ok: true, puzzle: generatePuzzle(seed) });
  } catch (err) {
    ctx.postMessage({ seed, ok: false, error: String(err) });
  }
};
