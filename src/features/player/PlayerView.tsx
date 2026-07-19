import type { PlayerSnapshot } from "../../audio/AudioPlayer";
import { formatDuration } from "../../utils/time";

export function PlayerView({
  player,
  onToggle,
  onPrevious,
  onNext,
  onSeek,
  onSeekBy,
  onAllowUnanalyzed,
}: {
  player: PlayerSnapshot;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onSeekBy: (seconds: number) => void;
  onAllowUnanalyzed: () => void;
}) {
  const duration = player.durationSeconds || 0;
  return (
    <section className="screen player-screen" aria-labelledby="player-title">
      <div className="now-art" aria-hidden="true">
        <span>LQ</span>
      </div>
      <div className="player-screen__body">
        <p className="overline">再生中</p>
        <h1 id="player-title">
          {player.currentTrack?.displayName ?? "キューから曲を選んでください"}
        </h1>
        <p className="player-screen__meta">
          {player.currentTrack?.integratedLUFS !== null && player.currentTrack
            ? `${player.currentTrack.integratedLUFS.toFixed(1)} LUFS・${player.gainDB.toFixed(1)} dB`
            : "解析待ち"}
        </p>
        {player.message ? <p className="notice notice--inline">{player.message}</p> : null}
        {player.waitingForAnalysis ? (
          <button type="button" onClick={onAllowUnanalyzed}>
            調整なしで再生
          </button>
        ) : null}
        <div className="seek">
          <span>{formatDuration(player.currentTimeSeconds)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            value={Math.min(player.currentTimeSeconds, Math.max(1, duration))}
            onChange={(event) => onSeek(Number(event.currentTarget.value))}
            aria-label="再生位置"
          />
          <span>{formatDuration(duration)}</span>
        </div>
        <div className="player-controls">
          <button type="button" onClick={() => onSeekBy(-10)}>
            10秒戻る
          </button>
          <button type="button" onClick={onPrevious}>
            前
          </button>
          <button className="primary-action" type="button" onClick={onToggle}>
            {player.playing ? "一時停止" : "再生"}
          </button>
          <button type="button" onClick={onNext}>
            次
          </button>
          <button type="button" onClick={() => onSeekBy(10)}>
            10秒進む
          </button>
        </div>
      </div>
    </section>
  );
}
