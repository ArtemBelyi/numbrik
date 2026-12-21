import { generatePuzzle } from '../core/generator.ts';
import type { WorkerRequest, WorkerResponse } from '../core/types.ts';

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
