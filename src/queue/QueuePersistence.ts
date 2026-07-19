import type { QueueController } from "./QueueController";

export class QueuePersistence {
  private lastPersistedAt = 0;

  constructor(
    private readonly queueController: QueueController,
    private readonly intervalMs: number,
  ) {}

  async persistCurrentTime(seconds: number, force = false): Promise<void> {
    const timestamp = Date.now();
    if (!force && timestamp - this.lastPersistedAt < this.intervalMs) return;
    this.lastPersistedAt = timestamp;
    await this.queueController.setCurrentTime(seconds);
  }
}
