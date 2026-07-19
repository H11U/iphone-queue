import { AppError } from "../types/errors";
import { parseWavMetadata } from "../wav/WavParser";
import { streamPcmChunks } from "../wav/WavStreamDecoder";
import { createLoudnessMeter } from "./wasm/LibEbur128Facade";
import type { LoudnessProgress, LoudnessResult } from "./LoudnessAnalyzer";

type AnalyzeRequest = {
  type: "analyze";
  requestId: string;
  trackId: string;
  file: File;
};

type AbortRequest = {
  type: "abort";
  requestId: string;
};

type WorkerRequest = AnalyzeRequest | AbortRequest;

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

const controllers = new Map<string, AbortController>();

function post(message: WorkerResponse): void {
  self.postMessage(message);
}

async function analyze(request: AnalyzeRequest): Promise<void> {
  const controller = new AbortController();
  controllers.set(request.requestId, controller);
  try {
    const metadata = await parseWavMetadata(request.file);
    const meter = await createLoudnessMeter(metadata.sampleRate, metadata.channelCount);

    for await (const chunk of streamPcmChunks(request.file, metadata, controller.signal)) {
      meter.addFrames(chunk.samples, chunk.frames, metadata.channelCount);
      post({
        type: "progress",
        requestId: request.requestId,
        progress: {
          processedFrames: chunk.processedFrames,
          totalFrames: chunk.totalFrames,
          ratio: chunk.totalFrames > 0 ? chunk.processedFrames / chunk.totalFrames : 0,
        },
      });
    }

    post({
      type: "done",
      requestId: request.requestId,
      result: {
        integratedLUFS: meter.integratedLufs(),
      },
    });
  } catch (error) {
    if (controller.signal.aborted) return;
    const code = error instanceof AppError ? error.code : "ANALYSIS_FAILED";
    const message = error instanceof Error ? error.message : "Analysis failed.";
    post({ type: "error", requestId: request.requestId, code, message });
  } finally {
    controllers.delete(request.requestId);
  }
}

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type === "abort") {
    controllers.get(event.data.requestId)?.abort();
    return;
  }
  void analyze(event.data);
});
