import type { OpfsTrackStore } from "../storage/OpfsTrackStore";
import type { TrackRepository } from "../storage/TrackRepository";
import { AppError } from "../types/errors";
import { createId } from "../utils/uuid";
import type { LoudnessAnalyzer, LoudnessProgress, LoudnessResult } from "./LoudnessAnalyzer";

type WorkerResponse =
  | {
      type: "progress";
      requestId: string;
      progress: LoudnessProgress;
    }
  | {
      type: "done";
      requestId: string;
      result: LoudnessResult;
    }
  | {
      type: "error";
      requestId: string;
      code: string;
      message: string;
    };

interface PendingRequest {
  resolve: (result: LoudnessResult) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: LoudnessProgress) => void;
}

export class AnalysisWorkerClient implements LoudnessAnalyzer {
  private readonly worker: Worker;
  private readonly pending = new Map<string, PendingRequest>();

  constructor(
    private readonly tracks: TrackRepository,
    private readonly store: OpfsTrackStore,
  ) {
    this.worker = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
    this.worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) =>
      this.handleMessage(event.data),
    );
  }

  async analyze(
    trackId: string,
    signal?: AbortSignal,
    onProgress?: (progress: LoudnessProgress) => void,
  ): Promise<LoudnessResult> {
    const track = await this.tracks.require(trackId);
    const file = await this.store.getTrackFile(track.opfsFileName);
    const requestId = createId();

    return new Promise<LoudnessResult>((resolve, reject) => {
      const abort = (): void => {
        this.worker.postMessage({ type: "abort", requestId });
        this.pending.delete(requestId);
        reject(new DOMException("Analysis aborted.", "AbortError"));
      };
      if (signal?.aborted) {
        abort();
        return;
      }
      signal?.addEventListener("abort", abort, { once: true });
      this.pending.set(requestId, {
        resolve: (result) => {
          signal?.removeEventListener("abort", abort);
          resolve(result);
        },
        reject: (error) => {
          signal?.removeEventListener("abort", abort);
          reject(error);
        },
        onProgress,
      });
      this.worker.postMessage({ type: "analyze", requestId, trackId, file });
    });
  }

  terminate(): void {
    this.worker.terminate();
    for (const pending of this.pending.values()) {
      pending.reject(new AppError("ANALYSIS_FAILED", "Analysis worker was terminated."));
    }
    this.pending.clear();
  }

  private handleMessage(message: WorkerResponse): void {
    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    if (message.type === "progress") {
      pending.onProgress?.(message.progress);
      return;
    }
    this.pending.delete(message.requestId);
    if (message.type === "done") {
      pending.resolve(message.result);
      return;
    }
    pending.reject(new AppError(message.code as "ANALYSIS_FAILED", message.message));
  }
}
