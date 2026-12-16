// Drag-hint worker: computes quality bands for the dragged task's duration
// over the visible range. The heavy scoring runs off the main thread.
import { computeDragBands, type DragComputeInput, type DragComputeResult } from '../features/suggest/workerCompute.ts';

interface WorkerRequest {
  id: number;
  input: DragComputeInput;
}

interface WorkerResponse {
  id: number;
  result: DragComputeResult;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (msg: WorkerResponse) => void;
};

ctx.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, input } = e.data;
  ctx.postMessage({ id, result: computeDragBands(input) });
};
