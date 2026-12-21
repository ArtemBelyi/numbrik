import GeneratorWorker from './generator.worker.ts?worker';
import type { GeneratedPuzzle, WorkerRequest, WorkerResponse } from '../core/types.ts';

const GENERATION_TIMEOUT_MS = 10_000;
type ErrorReason = 'unavailable' | 'failed' | 'timeout';

export class PuzzleRequestError extends Error {
  readonly reason: ErrorReason;

  constructor(reason: ErrorReason, cause?: unknown) {
    super(reason, { cause });
    this.reason = reason;
  }
}

let worker: Worker | null = null;

export async function requestPuzzle(seed: number): Promise<GeneratedPuzzle> {
  try {
    worker ??= new GeneratorWorker();
  } catch (error) {
    throw new PuzzleRequestError('unavailable', error);
  }

  const activeWorker = worker;
  return new Promise((resolve, reject) => {
    function cleanup(): void {
      window.clearTimeout(timer);
      activeWorker.removeEventListener('message', onMessage);
      activeWorker.removeEventListener('error', onError);
      activeWorker.removeEventListener('messageerror', onError);
    }

    function abort(reason: ErrorReason): void {
      cleanup();
      activeWorker.terminate();
      worker = null;
      reject(new PuzzleRequestError(reason));
    }

    function onMessage({ data }: MessageEvent<WorkerResponse>): void {
      if (data.seed !== seed) return;
      cleanup();
      if (data.ok) {
        resolve(data.puzzle);
      } else {
        reject(new PuzzleRequestError('failed', data.error));
      }
    }

    function onError(): void {
      abort('unavailable');
    }

    const timer = window.setTimeout(
      () => abort('timeout'),
      GENERATION_TIMEOUT_MS,
    );
    activeWorker.addEventListener('message', onMessage);
    activeWorker.addEventListener('error', onError);
    activeWorker.addEventListener('messageerror', onError);
    const request: WorkerRequest = { seed };
    try {
      activeWorker.postMessage(request);
    } catch {
      onError();
    }
  });
}
