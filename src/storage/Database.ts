import { STORAGE_CONFIG } from "../constants/config";
import { AppError } from "../types/errors";
import type {
  AnalysisCacheRecord,
  QueueStateRecord,
  SettingsRecord,
  TrackRecord,
} from "../types/models";

export const STORE_NAMES = {
  tracks: "tracks",
  analysisCaches: "analysisCaches",
  queueState: "queueState",
  settings: "settings",
  fallbackFiles: "fallbackFiles",
} as const;

export interface FallbackFileRecord {
  name: string;
  blob: Blob;
  kind: "track" | "temp";
  updatedAt: number;
}

export type StoreName = (typeof STORE_NAMES)[keyof typeof STORE_NAMES];

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new AppError("INDEXEDDB_FAILED", "IndexedDB request failed.", { cause: request.error }),
      );
  });
}

export function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        new AppError("INDEXEDDB_FAILED", "IndexedDB transaction failed.", {
          cause: transaction.error,
        }),
      );
    transaction.onabort = () =>
      reject(
        new AppError("INDEXEDDB_FAILED", "IndexedDB transaction aborted.", {
          cause: transaction.error,
        }),
      );
  });
}

export class Database {
  private dbPromise: Promise<IDBDatabase> | null = null;

  open(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(STORAGE_CONFIG.databaseName, STORAGE_CONFIG.databaseVersion);
      request.onerror = () =>
        reject(
          new AppError("INDEXEDDB_FAILED", "Failed to open IndexedDB.", { cause: request.error }),
        );
      request.onupgradeneeded = () => this.upgrade(request.result);
      request.onsuccess = () => resolve(request.result);
    });
    return this.dbPromise;
  }

  async withStore<T>(
    storeName: StoreName,
    mode: IDBTransactionMode,
    callback: (store: IDBObjectStore, transaction: IDBTransaction) => Promise<T> | T,
  ): Promise<T> {
    const db = await this.open();
    const transaction = db.transaction(storeName, mode);
    const result = await callback(transaction.objectStore(storeName), transaction);
    await transactionDone(transaction);
    return result;
  }

  async withStores<T>(
    storeNames: StoreName[],
    mode: IDBTransactionMode,
    callback: (
      stores: Record<StoreName, IDBObjectStore>,
      transaction: IDBTransaction,
    ) => Promise<T> | T,
  ): Promise<T> {
    const db = await this.open();
    const transaction = db.transaction(storeNames, mode);
    const stores = {} as Record<StoreName, IDBObjectStore>;
    for (const name of storeNames) {
      stores[name] = transaction.objectStore(name);
    }
    const result = await callback(stores, transaction);
    await transactionDone(transaction);
    return result;
  }

  private upgrade(db: IDBDatabase): void {
    if (!db.objectStoreNames.contains(STORE_NAMES.tracks)) {
      const tracks = db.createObjectStore(STORE_NAMES.tracks, { keyPath: "id" });
      tracks.createIndex("analysisState", "analysisState");
      tracks.createIndex("importedAt", "importedAt");
    }
    if (!db.objectStoreNames.contains(STORE_NAMES.analysisCaches)) {
      const caches = db.createObjectStore(STORE_NAMES.analysisCaches, { keyPath: "cacheKey" });
      caches.createIndex("lastUsedAt", "lastUsedAt");
    }
    if (!db.objectStoreNames.contains(STORE_NAMES.queueState)) {
      db.createObjectStore(STORE_NAMES.queueState, { keyPath: "id" });
    }
    if (!db.objectStoreNames.contains(STORE_NAMES.settings)) {
      db.createObjectStore(STORE_NAMES.settings, { keyPath: "id" });
    }
    if (!db.objectStoreNames.contains(STORE_NAMES.fallbackFiles)) {
      const files = db.createObjectStore(STORE_NAMES.fallbackFiles, { keyPath: "name" });
      files.createIndex("kind", "kind");
      files.createIndex("updatedAt", "updatedAt");
    }
  }
}

export type PersistedRecord =
  | TrackRecord
  | AnalysisCacheRecord
  | QueueStateRecord
  | SettingsRecord
  | FallbackFileRecord;
