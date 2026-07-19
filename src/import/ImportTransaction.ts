import { LOUDNESS_CONFIG } from "../constants/config";
import type { AnalysisQueue } from "../analysis/AnalysisQueue";
import type { AnalysisCacheRepository } from "../storage/AnalysisCacheRepository";
import type { OpfsTrackStore } from "../storage/OpfsTrackStore";
import type { TrackRepository } from "../storage/TrackRepository";
import { AppError } from "../types/errors";
import type { TrackRecord } from "../types/models";
import { now } from "../utils/time";
import { createId } from "../utils/uuid";
import { isWavCandidate, parseWavMetadata } from "../wav/WavParser";
import { IncrementalSha256 } from "./IncrementalHasher";

export type ImportStatus = "imported" | "duplicate" | "failed";

export interface ImportProgress {
  fileName: string;
  processedBytes: number;
  totalBytes: number;
  ratio: number;
}

export interface ImportResult {
  status: ImportStatus;
  fileName: string;
  track: TrackRecord | null;
  message: string;
}

export class ImportTransaction {
  constructor(
    private readonly store: OpfsTrackStore,
    private readonly tracks: TrackRepository,
    private readonly cache: AnalysisCacheRepository,
    private readonly analysisQueue: AnalysisQueue,
  ) {}

  async importFile(
    file: File,
    signal?: AbortSignal,
    onProgress?: (progress: ImportProgress) => void,
  ): Promise<ImportResult> {
    const tempName = `temp-${createId()}.wav`;
    const hasher = new IncrementalSha256();

    if (!isWavCandidate(file)) {
      throw new AppError("NOT_WAV", "Only WAV files are accepted.");
    }

    try {
      await this.store.writeTempFromBlob(file, tempName, {
        signal,
        onChunk: (chunk, processedBytes, totalBytes) => {
          hasher.update(chunk);
          onProgress?.({
            fileName: file.name,
            processedBytes,
            totalBytes,
            ratio: totalBytes > 0 ? processedBytes / totalBytes : 0,
          });
        },
      });

      const fileSHA256 = hasher.digest();
      const tempFile = await this.store.getTempFile(tempName);
      const metadata = await parseWavMetadata(tempFile);
      const duplicate = await this.tracks.findBySHA256(fileSHA256);
      if (duplicate) {
        await this.store.deleteTempFile(tempName);
        return {
          status: "duplicate",
          fileName: file.name,
          track: duplicate,
          message: "完全に同一のWAVは既に登録済みです。",
        };
      }

      const trackId = createId();
      const opfsFileName = `${trackId}.wav`;
      const cacheHit = await this.cache.getReusable(fileSHA256);
      const timestamp = now();
      const track: TrackRecord = {
        id: trackId,
        displayName: file.name,
        opfsFileName,
        fileSHA256,
        fileSize: file.size,
        durationSeconds: metadata.durationSeconds,
        sampleRate: metadata.sampleRate,
        channelCount: metadata.channelCount,
        bitsPerSample: metadata.bitsPerSample,
        sampleFormat: metadata.sampleFormat,
        integratedLUFS: cacheHit?.integratedLUFS ?? null,
        analysisVersion: LOUDNESS_CONFIG.analysisVersion,
        measurementProfileId: LOUDNESS_CONFIG.measurementProfileId,
        analysisState: cacheHit ? "ready" : "pending",
        analysisProgress: cacheHit ? 1 : 0,
        analysisErrorCode: null,
        analysisErrorMessage: null,
        importedAt: timestamp,
        updatedAt: timestamp,
        lastPlayedAt: null,
      };

      await this.store.commitTemp(tempName, opfsFileName);
      await this.tracks.put(track);
      if (!cacheHit) this.analysisQueue.enqueue(track.id);
      return {
        status: "imported",
        fileName: file.name,
        track,
        message: cacheHit
          ? "解析キャッシュを再利用しました。"
          : "WAVを保存し、解析待ちに追加しました。",
      };
    } catch (error) {
      await this.store.deleteTempFile(tempName);
      throw error;
    }
  }
}
