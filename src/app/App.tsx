import { useCallback, useEffect, useMemo, useState } from "react";
import type { PlayerSnapshot } from "../audio/AudioPlayer";
import { MiniPlayer } from "../components/MiniPlayer";
import { TabBar } from "../components/TabBar";
import { LibraryView } from "../features/library/LibraryView";
import { PlayerView } from "../features/player/PlayerView";
import { QueueView } from "../features/queue/QueueView";
import { SettingsView } from "../features/settings/SettingsView";
import type { ImportProgress } from "../import/ImportTransaction";
import type { QueueSnapshot } from "../queue/QueueTypes";
import type {
  IntegrityIssue,
  RepeatMode,
  SettingsRecord,
  StorageSummary,
  TrackRecord,
} from "../types/models";
import { getUserMessageForError } from "../types/errors";
import { useAppServices } from "./AppServicesContext";
import type { AppTab } from "./routes";

type WakeLockApi = {
  request(type: "screen"): Promise<{ release(): Promise<void> }>;
};

function sortTracks(tracks: TrackRecord[], sort: SettingsRecord["lastLibrarySort"]): TrackRecord[] {
  const copy = [...tracks];
  if (sort === "name-asc") {
    return copy.sort((a, b) => a.displayName.localeCompare(b.displayName, "ja"));
  }
  if (sort === "name-desc") {
    return copy.sort((a, b) => b.displayName.localeCompare(a.displayName, "ja"));
  }
  return copy.sort((a, b) => b.importedAt - a.importedAt);
}

function detectPrivateStorageWarning(): boolean {
  try {
    localStorage.setItem("loudness-queue-private-test", "1");
    localStorage.removeItem("loudness-queue-private-test");
    return false;
  } catch {
    return true;
  }
}

export function App() {
  const services = useAppServices();
  const [activeTab, setActiveTab] = useState<AppTab>("library");
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [settings, setSettings] = useState<SettingsRecord | null>(null);
  const [queue, setQueue] = useState<QueueSnapshot | null>(null);
  const [summary, setSummary] = useState<StorageSummary | null>(null);
  const [player, setPlayer] = useState<PlayerSnapshot>(() => services.player.snapshot());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pwaStatus, setPwaStatus] = useState<string | null>(null);
  const [privateWarning] = useState(detectPrivateStorageWarning);
  const [integrityIssues, setIntegrityIssues] = useState<IntegrityIssue[]>([]);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [loadedSettings, loadedTracks, loadedQueue, loadedSummary] = await Promise.all([
      services.settings.get(),
      services.tracks.list(),
      services.queue.snapshot(),
      services.storage.summary(),
    ]);
    setSettings(loadedSettings);
    setTracks(sortTracks(loadedTracks, loadedSettings.lastLibrarySort));
    setQueue(loadedQueue);
    setSummary(loadedSummary);
    setPlayer(services.player.snapshot());
  }, [services]);

  useEffect(() => {
    void refresh();
    const refreshListener = () => void refresh();
    const playerListener = () => setPlayer(services.player.snapshot());
    services.queue.addEventListener("change", refreshListener);
    services.analysisQueue.addEventListener("change", refreshListener);
    services.importer.addEventListener("change", refreshListener);
    services.player.addEventListener("change", playerListener);
    services.importer.addEventListener("progress", ((event: CustomEvent<ImportProgress>) => {
      setImportProgress(event.detail);
    }) as EventListener);
    return () => {
      services.queue.removeEventListener("change", refreshListener);
      services.analysisQueue.removeEventListener("change", refreshListener);
      services.importer.removeEventListener("change", refreshListener);
      services.player.removeEventListener("change", playerListener);
    };
  }, [refresh, services]);

  useEffect(() => {
    const onlineListener = () => setOnline(navigator.onLine);
    const pwaListener = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : null;
      setPwaStatus(
        detail === "offline-ready" ? "オフライン起動の準備ができました。" : "更新を取得しました。",
      );
    };
    const persistPosition = () => void services.player.persistPositionNow();
    window.addEventListener("online", onlineListener);
    window.addEventListener("offline", onlineListener);
    window.addEventListener("pwa-status", pwaListener);
    window.addEventListener("pagehide", persistPosition);
    document.addEventListener("visibilitychange", persistPosition);
    return () => {
      window.removeEventListener("online", onlineListener);
      window.removeEventListener("offline", onlineListener);
      window.removeEventListener("pwa-status", pwaListener);
      window.removeEventListener("pagehide", persistPosition);
      document.removeEventListener("visibilitychange", persistPosition);
    };
  }, [services.player]);

  useEffect(() => {
    if (!settings?.keepScreenAwakeWhilePlaying || !player.playing) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!wakeLock) return;
    let released = false;
    let sentinel: { release(): Promise<void> } | null = null;
    void wakeLock.request("screen").then((lock) => {
      if (released) void lock.release();
      else sentinel = lock;
    });
    return () => {
      released = true;
      void sentinel?.release();
    };
  }, [player.playing, settings?.keepScreenAwakeWhilePlaying]);

  const tracksById = useMemo(() => new Map(tracks.map((track) => [track.id, track])), [tracks]);

  const showError = useCallback((error: unknown) => {
    setNotice(getUserMessageForError(error));
  }, []);

  const handleFiles = useCallback(
    (files: FileList) => {
      setNotice(null);
      void services.importer
        .importFiles(files)
        .then((report) => {
          const imported = report.results.filter((result) => result.status === "imported").length;
          const duplicate = report.results.filter((result) => result.status === "duplicate").length;
          setNotice(
            `取り込み完了: ${imported}曲 / 重複 ${duplicate}曲 / エラー ${report.errors.length}件`,
          );
          setImportProgress(null);
          void refresh();
        })
        .catch(showError);
    },
    [refresh, services.importer, showError],
  );

  const toggleSelection = useCallback((trackId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  }, []);

  const playNow = useCallback(
    (trackId: string) => {
      void services.queue
        .playNow(trackId)
        .then(() => services.player.playCurrent())
        .catch(showError);
    },
    [services.player, services.queue, showError],
  );

  const addToQueue = useCallback(
    (trackIds: string[]) => {
      void services.queue
        .addToEnd(trackIds)
        .then(() => {
          setSelectedIds(new Set());
          setNotice(`${trackIds.length}曲をキューに追加しました。`);
        })
        .catch(showError);
    },
    [services.queue, showError],
  );

  const replaceQueue = useCallback(
    (trackIds: string[]) => {
      void services.queue
        .replaceAndPlay(trackIds)
        .then(() => services.player.playCurrent())
        .then(() => setSelectedIds(new Set()))
        .catch(showError);
    },
    [services.player, services.queue, showError],
  );

  const reanalyze = useCallback(
    (trackId: string) => {
      void services.tracks
        .updateAnalysisState(trackId, {
          analysisState: "pending",
          analysisProgress: 0,
          integratedLUFS: null,
          analysisErrorCode: null,
          analysisErrorMessage: null,
        })
        .then(() => services.analysisQueue.enqueue(trackId, true))
        .then(refresh)
        .catch(showError);
    },
    [refresh, services.analysisQueue, services.tracks, showError],
  );

  const deleteTrack = useCallback(
    (track: TrackRecord) => {
      const enabled = settings?.confirmTrackDeletion ?? true;
      const ok =
        !enabled ||
        window.confirm(
          `「${track.displayName}」を削除しますか？\n\nWAVファイルと、この曲のライブラリ情報が削除されます。\n同じファイルを再度追加した際に解析を省略できるよう、LUFS解析キャッシュは残ります。`,
        );
      if (!ok) return;
      void services.storage.deleteTrack(track.id).then(refresh).catch(showError);
    },
    [refresh, services.storage, settings?.confirmTrackDeletion, showError],
  );

  const changeSort = useCallback(
    (sort: SettingsRecord["lastLibrarySort"]) => {
      if (!settings) return;
      void services.settings
        .put({ ...settings, lastLibrarySort: sort })
        .then(refresh)
        .catch(showError);
    },
    [refresh, services.settings, settings, showError],
  );

  const moveQueueItem = useCallback(
    (itemId: string, beforeItemId: string | null) => {
      void services.queue.moveItem(itemId, beforeItemId).then(refresh).catch(showError);
    },
    [refresh, services.queue, showError],
  );

  const moveQueueByStep = useCallback(
    (itemId: string, delta: -1 | 1) => {
      if (!queue) return;
      const index = queue.items.findIndex((item) => item.id === itemId);
      if (index < 0) return;
      const beforeIndex =
        delta < 0 ? Math.max(0, index - 1) : Math.min(queue.items.length, index + 2);
      const beforeItemId = queue.items[beforeIndex]?.id ?? null;
      moveQueueItem(itemId, beforeItemId);
    },
    [moveQueueItem, queue],
  );

  const toggleSetting = useCallback(
    (
      key: keyof Pick<
        SettingsRecord,
        "keepScreenAwakeWhilePlaying" | "showTechnicalDetails" | "confirmTrackDeletion"
      >,
    ) => {
      if (!settings) return;
      void services.settings
        .put({ ...settings, [key]: !settings[key] })
        .then(refresh)
        .catch(showError);
    },
    [refresh, services.settings, settings, showError],
  );

  return (
    <div className="app-shell">
      <header className="top-status" aria-live="polite">
        {!online ? <span>オフライン</span> : <span>ローカル処理</span>}
        {privateWarning ? <span>プライベートブラウズでは永続保存を保証できません</span> : null}
        {pwaStatus ? <span>{pwaStatus}</span> : null}
      </header>

      {notice ? (
        <div className="notice" role="status">
          {notice}
        </div>
      ) : null}

      <main className="app-main">
        {activeTab === "library" ? (
          <LibraryView
            tracks={tracks}
            selectedIds={selectedIds}
            settings={settings}
            importProgress={importProgress}
            onFiles={handleFiles}
            onToggleSelected={toggleSelection}
            onSortChange={changeSort}
            onPlayNow={playNow}
            onPlayNext={(trackId) =>
              void services.queue
                .playNext(trackId)
                .then(() => setNotice("次に再生へ追加しました。"))
            }
            onAddToQueue={addToQueue}
            onReplaceQueue={replaceQueue}
            onReanalyze={reanalyze}
            onDelete={deleteTrack}
          />
        ) : null}
        {activeTab === "queue" ? (
          <QueueView
            queue={queue}
            tracksById={tracksById}
            draggingItemId={draggingItemId}
            onDragStart={setDraggingItemId}
            onDropBefore={(beforeItemId) => {
              if (draggingItemId) moveQueueItem(draggingItemId, beforeItemId);
              setDraggingItemId(null);
            }}
            onPlayItem={(itemId) => void services.player.playItem(itemId).catch(showError)}
            onRemoveItem={(itemId) =>
              void services.queue.removeItems([itemId]).then(refresh).catch(showError)
            }
            onMoveUp={(itemId) => moveQueueByStep(itemId, -1)}
            onMoveDown={(itemId) => moveQueueByStep(itemId, 1)}
            onClearQueue={() => {
              if (
                window.confirm("キューを空にしますか？\n\nWAV、Track、LUFS結果は削除されません。")
              ) {
                void services.queue.clear().then(refresh).catch(showError);
              }
            }}
            onPlayFromStart={() =>
              void services.queue
                .playFromStart()
                .then(() => services.player.playCurrent())
                .catch(showError)
            }
            onPrevious={() => void services.player.previous().catch(showError)}
            onNext={() => void services.player.next().catch(showError)}
            onRepeatChange={(mode: RepeatMode) =>
              void services.queue.setRepeatMode(mode).then(refresh)
            }
          />
        ) : null}
        {activeTab === "player" ? (
          <PlayerView
            player={player}
            onToggle={() =>
              void (player.playing ? services.player.pause() : services.player.playCurrent()).catch(
                showError,
              )
            }
            onPrevious={() => void services.player.previous().catch(showError)}
            onNext={() => void services.player.next().catch(showError)}
            onSeek={(seconds) => void services.player.seekTo(seconds).catch(showError)}
            onSeekBy={(seconds) => void services.player.seekBy(seconds).catch(showError)}
            onAllowUnanalyzed={() => void services.player.playCurrent(true).catch(showError)}
          />
        ) : null}
        {activeTab === "settings" ? (
          <SettingsView
            settings={settings}
            summary={summary}
            integrityIssues={integrityIssues}
            onToggle={toggleSetting}
            onRefreshSummary={() => void refresh()}
            onRequestPersistence={() =>
              void services.storage
                .requestPersistence()
                .then((result) =>
                  setNotice(result ? "ストレージ保護：許可済み" : "ストレージ保護：未許可"),
                )
                .then(refresh)
            }
            onCleanupTemp={() =>
              void services.storage
                .cleanupTempFiles()
                .then((count) => setNotice(`一時ファイルを${count}件削除しました。`))
                .then(refresh)
            }
            onRunIntegrityCheck={() =>
              void services.storage.integrityCheck().then((issues) => {
                setIntegrityIssues(issues);
                setNotice(
                  issues.length === 0
                    ? "整合性の問題は見つかりませんでした。"
                    : `${issues.length}件の候補があります。`,
                );
              })
            }
            onDeleteAnalysisCache={() => {
              if (
                window.confirm(
                  "解析キャッシュを削除しますか？\n\n削除済みの曲に対する解析履歴だけが削除されます。\n\n現在登録されている曲、WAVファイル、登録曲のLUFS、再生キュー、再生位置は削除されません。",
                )
              ) {
                void services.storage.deleteAnalysisCacheOnly().then(refresh).catch(showError);
              }
            }}
            onDeleteEverything={() => {
              const first = window.confirm(
                "すべての曲と解析データを削除します。\nこの操作は取り消せません。",
              );
              const second = first && window.confirm("本当にすべて削除しますか？");
              if (second)
                void services.storage.deleteAllApplicationData().then(refresh).catch(showError);
            }}
          />
        ) : null}
      </main>

      <MiniPlayer
        player={player}
        onOpen={() => setActiveTab("player")}
        onToggle={() =>
          void (player.playing ? services.player.pause() : services.player.playCurrent()).catch(
            showError,
          )
        }
        onNext={() => void services.player.next().catch(showError)}
      />
      <TabBar activeTab={activeTab} onChange={setActiveTab} />
    </div>
  );
}
