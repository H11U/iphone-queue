import type { AnalysisCacheRepository } from "../storage/AnalysisCacheRepository";
import type { TrackRepository } from "../storage/TrackRepository";
import type { AppErrorCode } from "../types/errors";
import { AppError } from "../types/errors";
import type { TrackRecord } from "../types/models";
import type { LoudnessAnalyzer } from "./LoudnessAnalyzer";

export class AnalysisQueue extends EventTarget {
  private readonly pendingTrackIds: string[] = [];
  private readonly activeControllers = new Map<string, AbortController>();
  private running = false;

  constructor(
    private readonly tracks: TrackRepository,
    private readonly cache: AnalysisCacheRepository,
    private readonly analyzer: LoudnessAnalyzer,
  ) {
    super();
  }

  async resumePending(): Promise<void> {
    await this.tracks.markStaleAnalyzingAsPending();
    const pending = await this.tracks.listByAnalysisState("pending");
    for (const track of pending) this.enqueue(track.id);
  }

  enqueue(trackId: string, priority = false): void {
    if (this.pendingTrackIds.includes(trackId) || this.activeControllers.has(trackId)) return;
    if (priority) this.pendingTrackIds.unshift(trackId);
    else this.pendingTrackIds.push(trackId);
    void this.pump();
  }

  abort(trackId: string): void {
    this.activeControllers.get(trackId)?.abort();
    const index = this.pendingTrackIds.indexOf(trackId);
    if (index >= 0) this.pendingTrackIds.splice(index, 1);
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.pendingTrackIds.length > 0) {
        const trackId = this.pendingTrackIds.shift();
        if (!trackId) continue;
        await this.analyzeTrack(trackId);
      }
    } finally {
      this.running = false;
    }
  }

  private async analyzeTrack(trackId: string): Promise<void> {
    let track: TrackRecord;
    try {
      track = await this.tracks.require(trackId);
    } catch {
      return;
    }
    if (track.analysisState === "ready") return;

    const controller = new AbortController();
    this.activeControllers.set(trackId, controller);
    try {
      await this.tracks.updateAnalysisState(trackId, {
        analysisState: "analyzing",
        analysisProgress: 0,
        analysisErrorCode: null,
        analysisErrorMessage: null,
      });
      this.emitChanged();
      const result = await this.analyzer.analyze(trackId, controller.signal, (progress) => {
        void this.tracks
          .updateAnalysisState(trackId, {
            analysisState: "analyzing",
            analysisProgress: Math.min(1, Math.max(0, progress.ratio)),
          })
          .then(() => this.emitChanged());
      });
      if (!Number.isFinite(result.integratedLUFS)) {
        throw new AppError("LOUDNESS_UNMEASURABLE", "Integrated LUFS is not finite.");
      }
      const existing = await this.tracks.get(trackId);
      if (!existing) return;
      await this.tracks.updateAnalysisState(trackId, {
        analysisState: "ready",
        analysisProgress: 1,
        integratedLUFS: result.integratedLUFS,
        analysisErrorCode: null,
        analysisErrorMessage: null,
      });
      await this.cache.upsertFromTrack({
        fileSHA256: existing.fileSHA256,
        integratedLUFS: result.integratedLUFS,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof AppError ? error.code : "ANALYSIS_FAILED";
      const message = error instanceof Error ? error.message : "LUFS analysis failed.";
      const existing = await this.tracks.get(trackId);
      if (existing) {
        await this.tracks.updateAnalysisState(trackId, {
          analysisState: "failed",
          analysisProgress: 0,
          analysisErrorCode: code satisfies AppErrorCode,
          analysisErrorMessage: message,
        });
      }
    } finally {
      this.activeControllers.delete(trackId);
      this.emitChanged();
    }
  }

  private emitChanged(): void {
    this.dispatchEvent(new Event("change"));
  }
}
