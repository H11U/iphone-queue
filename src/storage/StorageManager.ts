import type { QueueController } from "../queue/QueueController";
import type { IntegrityIssue, StorageSummary } from "../types/models";
import { formatBytes } from "../utils/bytes";
import { requestToPromise, STORE_NAMES, type Database } from "./Database";
import type { AnalysisCacheRepository } from "./AnalysisCacheRepository";
import type { OpfsTrackStore } from "./OpfsTrackStore";
import { createDefaultQueueState } from "./QueueRepository";
import type { QueueRepository } from "./QueueRepository";
import { createDefaultSettings } from "./SettingsRepository";
import type { SettingsRepository } from "./SettingsRepository";
import type { TrackRepository } from "./TrackRepository";

export class StorageManager {
  constructor(
    private readonly database: Database,
    private readonly tracks: TrackRepository,
    private readonly cache: AnalysisCacheRepository,
    private readonly queueRepository: QueueRepository,
    private readonly settingsRepository: SettingsRepository,
    private readonly queueController: QueueController,
    private readonly opfs: OpfsTrackStore,
  ) {}

  async summary(): Promise<StorageSummary> {
    const [tracks, analysisCacheCount, estimate, persisted, tempFileCount, opfsAvailable] =
      await Promise.all([
        this.tracks.list(),
        this.cache.count(),
        "storage" in navigator && "estimate" in navigator.storage
          ? navigator.storage.estimate()
          : Promise.resolve({ usage: undefined, quota: undefined }),
        "storage" in navigator && "persisted" in navigator.storage
          ? navigator.storage.persisted()
          : Promise.resolve(null),
        this.opfs.countTempFiles(),
        this.opfs.isOpfsAvailable(),
      ]);

    return {
      trackCount: tracks.length,
      wavBytes: tracks.reduce((sum, track) => sum + track.fileSize, 0),
      readyCount: tracks.filter((track) => track.analysisState === "ready").length,
      pendingCount: tracks.filter(
        (track) => track.analysisState === "pending" || track.analysisState === "analyzing",
      ).length,
      failedCount: tracks.filter((track) => track.analysisState === "failed").length,
      analysisCacheCount,
      analysisCacheApproxBytes: analysisCacheCount * 96,
      browserUsageBytes: estimate.usage ?? null,
      browserQuotaBytes: estimate.quota ?? null,
      persisted,
      tempFileCount,
      opfsAvailable,
    };
  }

  async requestPersistence(): Promise<boolean | null> {
    if (!("storage" in navigator) || !("persist" in navigator.storage)) return null;
    return navigator.storage.persist();
  }

  async deleteAnalysisCacheOnly(): Promise<void> {
    await this.cache.deleteAll();
  }

  async deleteTrack(trackId: string): Promise<void> {
    const track = await this.tracks.require(trackId);
    if (track.integratedLUFS !== null && Number.isFinite(track.integratedLUFS)) {
      await this.cache.upsertFromTrack({
        fileSHA256: track.fileSHA256,
        integratedLUFS: track.integratedLUFS,
      });
    }
    await this.queueController.removeTrackEverywhere(trackId);
    await this.opfs.deleteTrackFile(track.opfsFileName);
    await this.tracks.delete(trackId);
  }

  async deleteAllApplicationData(): Promise<void> {
    await this.opfs.deleteAllFiles();
    await this.database.withStores(
      [
        STORE_NAMES.tracks,
        STORE_NAMES.analysisCaches,
        STORE_NAMES.queueState,
        STORE_NAMES.settings,
        STORE_NAMES.fallbackFiles,
      ],
      "readwrite",
      async (stores) => {
        await Promise.all([
          requestToPromise(stores.tracks.clear()),
          requestToPromise(stores.analysisCaches.clear()),
          requestToPromise(stores.queueState.clear()),
          requestToPromise(stores.settings.clear()),
          requestToPromise(stores.fallbackFiles.clear()),
        ]);
      },
    );
    await this.queueRepository.put(createDefaultQueueState());
    await this.settingsRepository.put(createDefaultSettings());
    await this.queueController.refresh();
  }

  async cleanupAnalysisCacheLRU(): Promise<void> {
    await this.cache.trimLRU(10_000);
  }

  async cleanupTempFiles(): Promise<number> {
    return this.opfs.cleanupOldTempFiles();
  }

  async integrityCheck(): Promise<IntegrityIssue[]> {
    const [tracks, queueState] = await Promise.all([
      this.tracks.list(),
      this.queueRepository.get(),
    ]);
    const issues: IntegrityIssue[] = [];
    const trackIds = new Set(tracks.map((track) => track.id));

    for (const track of tracks) {
      try {
        await this.opfs.getTrackFile(track.opfsFileName);
      } catch {
        issues.push({
          id: `missing-file-${track.id}`,
          severity: "error",
          message: `${track.displayName} のWAVが見つかりません。`,
          repairHint: "曲を削除して再取り込みしてください。",
        });
      }
      if (track.analysisState === "ready" && !Number.isFinite(track.integratedLUFS)) {
        issues.push({
          id: `invalid-lufs-${track.id}`,
          severity: "error",
          message: `${track.displayName} は解析済みですがLUFS値が不正です。`,
          repairHint: "再解析してください。",
        });
      }
    }

    for (const item of queueState.items) {
      if (!trackIds.has(item.trackId)) {
        issues.push({
          id: `queue-missing-${item.id}`,
          severity: "warning",
          message: "キュー内に削除済み曲を参照する項目があります。",
          repairHint: "キューから該当項目を削除してください。",
        });
      }
    }

    const tempCount = await this.opfs.countTempFiles();
    if (tempCount > 0) {
      issues.push({
        id: "temp-files",
        severity: "info",
        message: `一時ファイルが${tempCount}件あります。`,
        repairHint: "一時ファイル整理を実行してください。",
      });
    }

    return issues;
  }

  describeSummary(summary: StorageSummary): string {
    return [
      `登録曲 ${summary.trackCount}曲`,
      `WAV ${formatBytes(summary.wavBytes)}`,
      `解析キャッシュ ${summary.analysisCacheCount}件`,
    ].join(" / ");
  }
}
