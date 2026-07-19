import { STORAGE_CONFIG } from "../constants/config";
import type { QueueStateRecord } from "../types/models";
import { now } from "../utils/time";
import { requestToPromise, STORE_NAMES, type Database } from "./Database";

export function createDefaultQueueState(): QueueStateRecord {
  return {
    id: STORAGE_CONFIG.queueStateId,
    items: [],
    currentItemId: null,
    currentTimeSeconds: 0,
    repeatMode: "off",
    updatedAt: now(),
  };
}

export class QueueRepository {
  constructor(private readonly database: Database) {}

  async get(): Promise<QueueStateRecord> {
    return this.database.withStore(STORE_NAMES.queueState, "readonly", async (store) => {
      const state = await requestToPromise<QueueStateRecord | undefined>(
        store.get(STORAGE_CONFIG.queueStateId),
      );
      return state ?? createDefaultQueueState();
    });
  }

  async put(state: QueueStateRecord): Promise<void> {
    await this.database.withStore(STORE_NAMES.queueState, "readwrite", async (store) => {
      await requestToPromise(store.put({ ...state, updatedAt: now() }));
    });
  }

  async clear(): Promise<void> {
    await this.put(createDefaultQueueState());
  }
}
