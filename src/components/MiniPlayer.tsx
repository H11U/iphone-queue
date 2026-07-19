import type { PlayerSnapshot } from "../audio/AudioPlayer";
import { formatDuration } from "../utils/time";

export function MiniPlayer({
  player,
  onOpen,
  onToggle,
  onNext,
}: {
  player: PlayerSnapshot;
  onOpen: () => void;
  onToggle: () => void;
  onNext: () => void;
}) {
  return (
    <aside className="mini-player" aria-label="ミニプレーヤー">
      <button className="mini-player__track" type="button" onClick={onOpen}>
        <span className="mini-player__title">
          {player.currentTrack?.displayName ?? "再生待機中"}
        </span>
        <span className="mini-player__meta">
          {formatDuration(player.currentTimeSeconds)} / {formatDuration(player.durationSeconds)}
        </span>
      </button>
      <button
        className="icon-button"
        type="button"
        onClick={onToggle}
        aria-label="再生または一時停止"
      >
        {player.playing ? "一時停止" : "再生"}
      </button>
      <button className="icon-button" type="button" onClick={onNext} aria-label="次の曲">
        次
      </button>
    </aside>
  );
}
