import { LOUDNESS_CONFIG } from "../constants/config";
import { AppError } from "../types/errors";
import type { AnalysisState, TrackRecord } from "../types/models";
import { bytesEqual } from "../utils/bytes";
import { now } from "../utils/time";
import { requestToPromise, STORE_NAMES, type Database } from "./Database";

export class TrackRepository {
  constructor(private readonly database: Database) {}

  async list(): Promise<TrackRecord[]> {
    return this.database.withStore(STORE_NAMES.tracks, "readonly", (store) =>
      requestToPromise<TrackRecord[]>(store.getAll()),
    );
  }

  async get(id: string): Promise<TrackRecord | null> {
    return this.database.withStore(STORE_NAMES.tracks, "readonly", async (store) => {
      const record = await requestToPromise<TrackRecord | undefined>(store.get(id));
      return record ?? null;
    });
  }

  async require(id: string): Promise<TrackRecord> {
    const track = await this.get(id);
    if (!track) throw new AppError("TRACK_NOT_FOUND", `Track not found: ${id}`);
    return track;
  }

  async put(track: TrackRecord): Promise<void> {
    await this.database.withStore(STORE_NAMES.tracks, "readwrite", async (store) => {
      await requestToPromise(store.put({ ...track, updatedAt: now() }));
    });
  }

  async delete(id: string): Promise<void> {
    await this.database.withStore(STORE_NAMES.tracks, "readwrite", async (store) => {
      await requestToPromise(store.delete(id));
    });
  }

  async findBySHA256(fileSHA256: ArrayBuffer): Promise<TrackRecord | null> {
    const tracks = await this.list();
    return tracks.find((track) => bytesEqual(track.fileSHA256, fileSHA256)) ?? null;
  }

  async listByAnalysisState(state: AnalysisState): Promise<TrackRecord[]> {
    const tracks = await this.list();
    return tracks.filter((track) => track.analysisState === state);
  }

  async markStaleAnalyzingAsPending(): Promise<void> {
    const tracks = await this.list();
    await Promise.all(
      tracks
        .filter((track) => track.analysisState === "analyzing")
        .map((track) =>
          this.put({
            ...track,
            analysisState: "pending",
            analysisProgress: 0,
            analysisErrorCode: null,
            analysisErrorMessage: null,
          }),
        ),
    );
  }

  async updateAnalysisState(
    id: string,
    patch: {
      analysisState: AnalysisState;
      analysisProgress?: number;
      integratedLUFS?: number | null;
      analysisErrorCode?: string | null;
      analysisErrorMessage?: string | null;
    },
  ): Promise<TrackRecord> {
    const track = await this.require(id);
    const updated: TrackRecord = {
      ...track,
      analysisState: patch.analysisState,
      analysisProgress: patch.analysisProgress ?? track.analysisProgress,
      integratedLUFS: patch.integratedLUFS ?? track.integratedLUFS,
      analysisErrorCode: patch.analysisErrorCode ?? null,
      analysisErrorMessage: patch.analysisErrorMessage ?? null,
      analysisVersion: LOUDNESS_CONFIG.analysisVersion,
      measurementProfileId: LOUDNESS_CONFIG.measurementProfileId,
      updatedAt: now(),
    };
    await this.put(updated);
    return updated;
  }

  async touchPlayed(id: string): Promise<void> {
    const track = await this.require(id);
    await this.put({ ...track, lastPlayedAt: now() });
  }
}
