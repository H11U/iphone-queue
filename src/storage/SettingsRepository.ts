import { STORAGE_CONFIG } from "../constants/config";
import type { SettingsRecord } from "../types/models";
import { requestToPromise, STORE_NAMES, type Database } from "./Database";

export function createDefaultSettings(): SettingsRecord {
  return {
    id: STORAGE_CONFIG.settingsId,
    keepScreenAwakeWhilePlaying: true,
    showTechnicalDetails: false,
    confirmTrackDeletion: true,
    lastLibrarySort: "imported-desc",
  };
}

export class SettingsRepository {
  constructor(private readonly database: Database) {}

  async get(): Promise<SettingsRecord> {
    return this.database.withStore(STORE_NAMES.settings, "readonly", async (store) => {
      const settings = await requestToPromise<SettingsRecord | undefined>(
        store.get(STORAGE_CONFIG.settingsId),
      );
      return settings ?? createDefaultSettings();
    });
  }

  async put(settings: SettingsRecord): Promise<void> {
    await this.database.withStore(STORE_NAMES.settings, "readwrite", async (store) => {
      await requestToPromise(store.put(settings));
    });
  }
}
