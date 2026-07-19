import type { QueueSnapshot } from "../../queue/QueueTypes";
import type { RepeatMode, TrackRecord } from "../../types/models";
import { describeGain } from "../../audio/GainCalculator";
import { formatDuration } from "../../utils/time";

export function QueueView({
  queue,
  tracksById,
  draggingItemId,
  onDragStart,
  onDropBefore,
  onPlayItem,
  onRemoveItem,
  onMoveUp,
  onMoveDown,
  onClearQueue,
  onPlayFromStart,
  onPrevious,
  onNext,
  onRepeatChange,
}: {
  queue: QueueSnapshot | null;
  tracksById: Map<string, TrackRecord>;
  draggingItemId: string | null;
  onDragStart: (itemId: string | null) => void;
  onDropBefore: (beforeItemId: string | null) => void;
  onPlayItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onMoveUp: (itemId: string) => void;
  onMoveDown: (itemId: string) => void;
  onClearQueue: () => void;
  onPlayFromStart: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onRepeatChange: (mode: RepeatMode) => void;
}) {
  const items = queue?.items ?? [];
  const totalSeconds = items.reduce(
    (sum, item) => sum + (tracksById.get(item.trackId)?.durationSeconds ?? 0),
    0,
  );

  return (
    <section className="screen" aria-labelledby="queue-title">
      <div className="screen__header">
        <div>
          <h1 id="queue-title">キュー</h1>
          <p>
            {items.length}曲・{formatDuration(totalSeconds)}
          </p>
        </div>
        <button type="button" onClick={onPlayFromStart} disabled={items.length === 0}>
          先頭から
        </button>
      </div>

      <div className="segmented" role="group" aria-label="リピート">
        {(["off", "one", "all"] as RepeatMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            className={queue?.repeatMode === mode ? "is-selected" : ""}
            onClick={() => onRepeatChange(mode)}
          >
            {mode === "off" ? "なし" : mode === "one" ? "1曲" : "全体"}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <button type="button" onClick={onPrevious} disabled={!queue?.currentItem}>
          前
        </button>
        <button type="button" onClick={onNext} disabled={items.length === 0}>
          次
        </button>
        <button
          className="danger-link"
          type="button"
          onClick={onClearQueue}
          disabled={items.length === 0}
        >
          空にする
        </button>
      </div>

      <div
        className="queue-list"
        onDragOver={(event) => event.preventDefault()}
        onDrop={() => onDropBefore(null)}
      >
        {items.map((item, index) => {
          const track = tracksById.get(item.trackId);
          const isCurrent = item.id === queue?.currentItemId;
          const section = isCurrent
            ? "現在再生中"
            : index > (queue?.currentIndex ?? -1)
              ? "次の曲"
              : "再生済み";
          return (
            <article
              className={isCurrent ? "queue-row queue-row--current" : "queue-row"}
              draggable
              key={item.id}
              onDragStart={() => onDragStart(item.id)}
              onDragEnd={() => onDragStart(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.stopPropagation();
                if (draggingItemId && draggingItemId !== item.id) onDropBefore(item.id);
              }}
            >
              <button className="queue-row__main" type="button" onClick={() => onPlayItem(item.id)}>
                <span className="queue-row__section">{section}</span>
                <span className="queue-row__title">{track?.displayName ?? "削除済みの曲"}</span>
                <span className="queue-row__meta">
                  {track?.integratedLUFS !== null && track
                    ? `${track.integratedLUFS?.toFixed(1)} LUFS・`
                    : ""}
                  {track ? describeGain(track.integratedLUFS) : ""}
                </span>
              </button>
              <div className="queue-row__actions">
                <button type="button" onClick={() => onMoveUp(item.id)} aria-label="上へ移動">
                  上
                </button>
                <button type="button" onClick={() => onMoveDown(item.id)} aria-label="下へ移動">
                  下
                </button>
                <button className="danger-link" type="button" onClick={() => onRemoveItem(item.id)}>
                  削除
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
