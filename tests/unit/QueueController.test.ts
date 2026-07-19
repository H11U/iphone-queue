import { describe, expect, it } from "vitest";
import { QueueController, type QueueStateStore } from "../../src/queue/QueueController";
import { createDefaultQueueState } from "../../src/storage/QueueRepository";
import type { QueueStateRecord } from "../../src/types/models";

class MemoryQueueStore implements QueueStateStore {
  state: QueueStateRecord = createDefaultQueueState();

  async get(): Promise<QueueStateRecord> {
    return this.state;
  }

  async put(state: QueueStateRecord): Promise<void> {
    this.state = state;
  }
}

describe("QueueController", () => {
  it("adds to end, next, and now while allowing duplicate tracks", async () => {
    const queue = new QueueController(new MemoryQueueStore());
    await queue.addToEnd(["a", "a"]);
    await queue.playFromStart();
    await queue.playNext("b");
    await queue.playNow("c");
    const snapshot = await queue.snapshot();
    expect(snapshot.items.map((item) => item.trackId)).toEqual(["a", "c", "b", "a"]);
    expect(snapshot.currentItem?.trackId).toBe("c");
  });

  it("removes every queue item when a track is deleted", async () => {
    const queue = new QueueController(new MemoryQueueStore());
    await queue.addToEnd(["a", "b", "a"]);
    await queue.removeTrackEverywhere("a");
    expect((await queue.snapshot()).items.map((item) => item.trackId)).toEqual(["b"]);
  });

  it("honors repeat modes on ended navigation", async () => {
    const queue = new QueueController(new MemoryQueueStore());
    await queue.addToEnd(["a", "b"]);
    await queue.playFromStart();
    await queue.setRepeatMode("one");
    expect((await queue.nextAfterEnd())?.trackId).toBe("a");
    await queue.setRepeatMode("all");
    await queue.nextManual();
    expect((await queue.nextAfterEnd())?.trackId).toBe("a");
    await queue.setRepeatMode("off");
    await queue.nextManual();
    expect(await queue.nextAfterEnd()).toBeNull();
  });
});
