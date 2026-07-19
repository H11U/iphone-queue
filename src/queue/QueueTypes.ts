import type { QueueItemRecord, QueueStateRecord, RepeatMode } from "../types/models";

export interface QueueSnapshot extends QueueStateRecord {
  currentIndex: number;
  currentItem: QueueItemRecord | null;
  nextItem: QueueItemRecord | null;
}

export interface QueueMutation {
  items?: QueueItemRecord[];
  currentItemId?: string | null;
  currentTimeSeconds?: number;
  repeatMode?: RepeatMode;
}
