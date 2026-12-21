import GeneratorWorker from './generator.worker.ts?worker';
import type { GeneratedPuzzle, WorkerRequest, WorkerResponse } from '../core/types.ts';

const GENERATION_TIMEOUT_MS = 10_000;
const WORKER_UNAVAILABLE = 'Генератор недоступен. Попробуйте открыть день ещё раз.';
let worker: Worker | null = null;

export async function requestPuzzle(seed: number): Promise<GeneratedPuzzle> {
  try {
    worker ??= new GeneratorWorker();
  } catch {
    throw new Error(WORKER_UNAVAILABLE);
  }

  const activeWorker = worker;
  return new Promise((resolve, reject) => {
    function cleanup(): void {
      window.clearTimeout(timer);
      activeWorker.removeEventListener('message', onMessage);
      activeWorker.removeEventListener('error', onError);
      activeWorker.removeEventListener('messageerror', onError);
    }

    function abort(message: string): void {
      cleanup();
      activeWorker.terminate();
      worker = null;
      reject(new Error(message));
    }

    function onMessage({ data }: MessageEvent<WorkerResponse>): void {
      if (data.seed !== seed) return;
      cleanup();
      if (data.ok) {
        resolve(data.puzzle);
      } else {
        console.error('Ошибка генерации', seed, data.error);
        reject(new Error('Не удалось создать головоломку на этот день.'));
      }
    }

    function onError(): void {
      abort(WORKER_UNAVAILABLE);
    }

    const timer = window.setTimeout(
      () => abort('Генерация заняла слишком много времени. Попробуйте открыть день ещё раз.'),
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
