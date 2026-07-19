import type { ImportProgress } from "../../import/ImportTransaction";
import type { SettingsRecord, TrackRecord } from "../../types/models";
import { describeGain } from "../../audio/GainCalculator";
import { formatBytes } from "../../utils/bytes";
import { formatDuration } from "../../utils/time";

function statusText(track: TrackRecord): string {
  if (track.analysisState === "ready") return "解析済み";
  if (track.analysisState === "analyzing") {
    return `解析中 ${Math.round(track.analysisProgress * 100)}%`;
  }
  if (track.analysisState === "failed") return "解析失敗";
  return "解析待ち";
}

export function LibraryView({
  tracks,
  selectedIds,
  settings,
  importProgress,
  onFiles,
  onToggleSelected,
  onSortChange,
  onPlayNow,
  onPlayNext,
  onAddToQueue,
  onReplaceQueue,
  onReanalyze,
  onDelete,
}: {
  tracks: TrackRecord[];
  selectedIds: Set<string>;
  settings: SettingsRecord | null;
  importProgress: ImportProgress | null;
  onFiles: (files: FileList) => void;
  onToggleSelected: (trackId: string) => void;
  onSortChange: (sort: SettingsRecord["lastLibrarySort"]) => void;
  onPlayNow: (trackId: string) => void;
  onPlayNext: (trackId: string) => void;
  onAddToQueue: (trackIds: string[]) => void;
  onReplaceQueue: (trackIds: string[]) => void;
  onReanalyze: (trackId: string) => void;
  onDelete: (track: TrackRecord) => void;
}) {
  const selectedTrackIds = tracks
    .filter((track) => selectedIds.has(track.id))
    .map((track) => track.id);

  return (
    <section className="screen" aria-labelledby="library-title">
      <div className="screen__header">
        <div>
          <h1 id="library-title">ライブラリ</h1>
          <p>{tracks.length}曲のローカルWAV</p>
        </div>
        <label className="primary-file-button">
          WAV追加
          <input
            type="file"
            accept=".wav,audio/wav,audio/x-wav"
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) onFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
      </div>

      {importProgress ? (
        <div className="progress-panel" role="status">
          <span>{importProgress.fileName}</span>
          <progress value={importProgress.ratio} max={1} />
        </div>
      ) : null}

      <div className="toolbar">
        <select
          aria-label="ライブラリ並べ替え"
          value={settings?.lastLibrarySort ?? "imported-desc"}
          onChange={(event) =>
            onSortChange(event.currentTarget.value as SettingsRecord["lastLibrarySort"])
          }
        >
          <option value="imported-desc">追加順</option>
          <option value="name-asc">名前 A-Z</option>
          <option value="name-desc">名前 Z-A</option>
        </select>
        <button
          type="button"
          disabled={selectedTrackIds.length === 0}
          onClick={() => onAddToQueue(selectedTrackIds)}
        >
          選択を追加
        </button>
        <button
          type="button"
          disabled={selectedTrackIds.length === 0}
          onClick={() => onReplaceQueue(selectedTrackIds)}
        >
          置換して再生
        </button>
      </div>

      <div className="track-list">
        {tracks.map((track) => (
          <article className="track-row" key={track.id}>
            <label className="track-row__select">
              <input
                type="checkbox"
                checked={selectedIds.has(track.id)}
                onChange={() => onToggleSelected(track.id)}
                aria-label={`${track.displayName}を選択`}
              />
            </label>
            <button className="track-row__main" type="button" onClick={() => onPlayNow(track.id)}>
              <span className="track-row__name">{track.displayName}</span>
              <span className="track-row__meta">
                {track.integratedLUFS !== null ? `${track.integratedLUFS.toFixed(1)} LUFS・` : ""}
                {describeGain(track.integratedLUFS)}・{formatDuration(track.durationSeconds)}
              </span>
              <span className={`status-pill status-pill--${track.analysisState}`}>
                {statusText(track)}
              </span>
              {settings?.showTechnicalDetails ? (
                <span className="track-row__technical">
                  {track.channelCount}ch / {track.sampleRate}Hz / {track.bitsPerSample}bit /{" "}
                  {formatBytes(track.fileSize)}
                </span>
              ) : null}
            </button>
            <div className="track-row__actions">
              <button type="button" onClick={() => onPlayNext(track.id)}>
                次に
              </button>
              <button type="button" onClick={() => onAddToQueue([track.id])}>
                追加
              </button>
              <button type="button" onClick={() => onReanalyze(track.id)}>
                再解析
              </button>
              <button className="danger-link" type="button" onClick={() => onDelete(track)}>
                削除
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
