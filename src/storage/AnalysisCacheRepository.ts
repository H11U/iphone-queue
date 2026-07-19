import { LOUDNESS_CONFIG } from "../constants/config";
import type { AnalysisCacheRecord } from "../types/models";
import { bytesToHex } from "../utils/bytes";
import { now } from "../utils/time";
import { requestToPromise, STORE_NAMES, type Database } from "./Database";

export interface AnalysisCacheKeyInput {
  fileSHA256: Uint8Array;
  analysisVersion: number;
  measurementProfileId: string;
}

export function createAnalysisCacheKey(input: AnalysisCacheKeyInput): string {
  return `${bytesToHex(input.fileSHA256)}::v${input.analysisVersion}::${input.measurementProfileId}`;
}

export class AnalysisCacheRepository {
  constructor(private readonly database: Database) {}

  createKey(fileSHA256: ArrayBuffer | Uint8Array): string {
    return createAnalysisCacheKey({
      fileSHA256: fileSHA256 instanceof Uint8Array ? fileSHA256 : new Uint8Array(fileSHA256),
      analysisVersion: LOUDNESS_CONFIG.analysisVersion,
      measurementProfileId: LOUDNESS_CONFIG.measurementProfileId,
    });
  }

  async get(cacheKey: string): Promise<AnalysisCacheRecord | null> {
    return this.database.withStore(STORE_NAMES.analysisCaches, "readonly", async (store) => {
      const record = await requestToPromise<AnalysisCacheRecord | undefined>(store.get(cacheKey));
      return record ?? null;
    });
  }

  async getReusable(fileSHA256: ArrayBuffer | Uint8Array): Promise<AnalysisCacheRecord | null> {
    const key = this.createKey(fileSHA256);
    const record = await this.get(key);
    if (!record) return null;
    const updated = { ...record, lastUsedAt: now() };
    await this.put(updated);
    return updated;
  }

  async put(record: AnalysisCacheRecord): Promise<void> {
    await this.database.withStore(STORE_NAMES.analysisCaches, "readwrite", async (store) => {
      await requestToPromise(store.put(record));
    });
  }

  async upsertFromTrack(input: { fileSHA256: ArrayBuffer; integratedLUFS: number }): Promise<void> {
    if (!Number.isFinite(input.integratedLUFS)) return;
    const timestamp = now();
    await this.put({
      cacheKey: this.createKey(input.fileSHA256),
      fileSHA256: input.fileSHA256,
      integratedLUFS: input.integratedLUFS,
      analysisVersion: LOUDNESS_CONFIG.analysisVersion,
      measurementProfileId: LOUDNESS_CONFIG.measurementProfileId,
      createdAt: timestamp,
      lastUsedAt: timestamp,
    });
    await this.trimLRU(LOUDNESS_CONFIG.maximumDeletedTrackCacheEntries);
  }

  async count(): Promise<number> {
    return this.database.withStore(STORE_NAMES.analysisCaches, "readonly", (store) =>
      requestToPromise<number>(store.count()),
    );
  }

  async list(): Promise<AnalysisCacheRecord[]> {
    return this.database.withStore(STORE_NAMES.analysisCaches, "readonly", (store) =>
      requestToPromise<AnalysisCacheRecord[]>(store.getAll()),
    );
  }

  async deleteAll(): Promise<void> {
    await this.database.withStore(STORE_NAMES.analysisCaches, "readwrite", async (store) => {
      await requestToPromise(store.clear());
    });
  }

  async trimLRU(maxEntries: number): Promise<void> {
    const records = await this.list();
    if (records.length <= maxEntries) return;
    const deleteCount = records.length - maxEntries;
    const victims = records.sort((a, b) => a.lastUsedAt - b.lastUsedAt).slice(0, deleteCount);
    await this.database.withStore(STORE_NAMES.analysisCaches, "readwrite", async (store) => {
      await Promise.all(victims.map((record) => requestToPromise(store.delete(record.cacheKey))));
    });
  }
}
