import type { QueueItemRecord, QueueStateRecord, RepeatMode } from "../types/models";
import { createId } from "../utils/uuid";
import type { QueueSnapshot } from "./QueueTypes";

export interface QueueStateStore {
  get(): Promise<QueueStateRecord>;
  put(state: QueueStateRecord): Promise<void>;
}

function createQueueItem(trackId: string): QueueItemRecord {
  return {
    id: createId(),
    trackId,
    addedAt: Date.now(),
  };
}

function getCurrentIndex(state: QueueStateRecord): number {
  if (!state.currentItemId) return -1;
  return state.items.findIndex((item) => item.id === state.currentItemId);
}

export class QueueController extends EventTarget {
  private statePromise: Promise<QueueStateRecord>;

  constructor(private readonly repository: QueueStateStore) {
    super();
    this.statePromise = repository.get();
  }

  async snapshot(): Promise<QueueSnapshot> {
    const state = await this.statePromise;
    const currentIndex = getCurrentIndex(state);
    const currentItem = currentIndex >= 0 ? state.items[currentIndex] : null;
    const nextItem =
      currentIndex >= 0 && currentIndex + 1 < state.items.length
        ? state.items[currentIndex + 1]
        : null;
    return {
      ...state,
      currentIndex,
      currentItem,
      nextItem,
    };
  }

  async addToEnd(trackIds: string[]): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      items: [...state.items, ...trackIds.map(createQueueItem)],
    }));
  }

  async playNext(trackId: string): Promise<QueueStateRecord> {
    return this.mutate((state) => {
      const currentIndex = getCurrentIndex(state);
      const insertAt = currentIndex >= 0 ? currentIndex + 1 : state.items.length;
      const items = [...state.items];
      items.splice(insertAt, 0, createQueueItem(trackId));
      return { ...state, items };
    });
  }

  async playNow(trackId: string): Promise<QueueStateRecord> {
    return this.mutate((state) => {
      const currentIndex = getCurrentIndex(state);
      const insertAt = currentIndex >= 0 ? currentIndex + 1 : state.items.length;
      const item = createQueueItem(trackId);
      const items = [...state.items];
      items.splice(insertAt, 0, item);
      return {
        ...state,
        items,
        currentItemId: item.id,
        currentTimeSeconds: 0,
      };
    });
  }

  async replaceAndPlay(trackIds: string[]): Promise<QueueStateRecord> {
    const items = trackIds.map(createQueueItem);
    return this.mutate((state) => ({
      ...state,
      items,
      currentItemId: items[0]?.id ?? null,
      currentTimeSeconds: 0,
    }));
  }

  async moveItem(itemId: string, beforeItemId: string | null): Promise<QueueStateRecord> {
    return this.mutate((state) => {
      const moving = state.items.find((item) => item.id === itemId);
      if (!moving) return state;
      const withoutMoving = state.items.filter((item) => item.id !== itemId);
      const insertAt = beforeItemId
        ? Math.max(
            0,
            withoutMoving.findIndex((item) => item.id === beforeItemId),
          )
        : withoutMoving.length;
      const items = [...withoutMoving];
      items.splice(insertAt, 0, moving);
      return { ...state, items };
    });
  }

  async removeItems(itemIds: string[]): Promise<QueueStateRecord> {
    const idSet = new Set(itemIds);
    return this.mutate((state) => {
      const currentRemoved = state.currentItemId ? idSet.has(state.currentItemId) : false;
      const currentIndex = getCurrentIndex(state);
      const items = state.items.filter((item) => !idSet.has(item.id));
      let currentItemId = state.currentItemId;
      if (currentRemoved) {
        currentItemId = items[Math.min(currentIndex, items.length - 1)]?.id ?? null;
      }
      return {
        ...state,
        items,
        currentItemId,
        currentTimeSeconds: currentRemoved ? 0 : state.currentTimeSeconds,
      };
    });
  }

  async removeTrackEverywhere(trackId: string): Promise<QueueStateRecord> {
    const state = await this.statePromise;
    return this.removeItems(
      state.items.filter((item) => item.trackId === trackId).map((item) => item.id),
    );
  }

  async clear(): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      items: [],
      currentItemId: null,
      currentTimeSeconds: 0,
    }));
  }

  async playFromStart(): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      currentItemId: state.items[0]?.id ?? null,
      currentTimeSeconds: 0,
    }));
  }

  async setCurrent(itemId: string | null, currentTimeSeconds = 0): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      currentItemId: itemId,
      currentTimeSeconds,
    }));
  }

  async setCurrentTime(seconds: number): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      currentTimeSeconds: Math.max(0, seconds),
    }));
  }

  async setRepeatMode(repeatMode: RepeatMode): Promise<QueueStateRecord> {
    return this.mutate((state) => ({
      ...state,
      repeatMode,
    }));
  }

  async nextAfterEnd(): Promise<QueueItemRecord | null> {
    const snapshot = await this.snapshot();
    if (!snapshot.currentItem) return null;
    if (snapshot.repeatMode === "one") {
      await this.setCurrent(snapshot.currentItem.id, 0);
      return snapshot.currentItem;
    }
    const next =
      snapshot.currentIndex + 1 < snapshot.items.length
        ? snapshot.items[snapshot.currentIndex + 1]
        : snapshot.repeatMode === "all"
          ? snapshot.items[0]
          : null;
    await this.setCurrent(next?.id ?? null, 0);
    return next;
  }

  async previous(): Promise<QueueItemRecord | null> {
    const snapshot = await this.snapshot();
    if (snapshot.currentIndex <= 0) return null;
    const previous = snapshot.items[snapshot.currentIndex - 1];
    await this.setCurrent(previous.id, 0);
    return previous;
  }

  async nextManual(): Promise<QueueItemRecord | null> {
    const snapshot = await this.snapshot();
    const next =
      snapshot.currentIndex + 1 < snapshot.items.length
        ? snapshot.items[snapshot.currentIndex + 1]
        : snapshot.repeatMode === "all"
          ? snapshot.items[0]
          : null;
    await this.setCurrent(next?.id ?? null, 0);
    return next;
  }

  async refresh(): Promise<void> {
    this.statePromise = this.repository.get();
    this.emitChanged();
  }

  private async mutate(
    mutator: (state: QueueStateRecord) => QueueStateRecord,
  ): Promise<QueueStateRecord> {
    const state = await this.statePromise;
    const next = mutator(state);
    await this.repository.put(next);
    this.statePromise = Promise.resolve(next);
    this.emitChanged();
    return next;
  }

  private emitChanged(): void {
    this.dispatchEvent(new Event("change"));
  }
}
