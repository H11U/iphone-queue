import { PLAYBACK_CONFIG } from "../constants/config";
import type { AnalysisQueue } from "../analysis/AnalysisQueue";
import type { QueueController } from "../queue/QueueController";
import { QueuePersistence } from "../queue/QueuePersistence";
import type { OpfsTrackStore } from "../storage/OpfsTrackStore";
import type { TrackRepository } from "../storage/TrackRepository";
import { AppError } from "../types/errors";
import type { QueueItemRecord, TrackRecord } from "../types/models";
import { calculateGainDB, dbToLinear } from "./GainCalculator";
import { AudioGraph } from "./AudioGraph";
import { MediaSessionController } from "./MediaSessionController";
import { PlaybackRecovery } from "./PlaybackRecovery";

export interface PlayerSnapshot {
  currentTrack: TrackRecord | null;
  currentItem: QueueItemRecord | null;
  playing: boolean;
  waitingForAnalysis: boolean;
  currentTimeSeconds: number;
  durationSeconds: number;
  gainDB: number;
  message: string | null;
}

export class AudioPlayer extends EventTarget {
  readonly graph = new AudioGraph();
  private readonly persistence: QueuePersistence;
  private readonly mediaSession = new MediaSessionController();
  private readonly recovery = new PlaybackRecovery();
  private objectUrl: string | null = null;
  private currentTrack: TrackRecord | null = null;
  private currentItem: QueueItemRecord | null = null;
  private waitingTrackId: string | null = null;
  private gainDB = 0;
  private playing = false;

  constructor(
    private readonly queue: QueueController,
    private readonly tracks: TrackRepository,
    private readonly store: OpfsTrackStore,
    private readonly analysisQueue: AnalysisQueue,
  ) {
    super();
    this.persistence = new QueuePersistence(queue, PLAYBACK_CONFIG.positionPersistIntervalMs);
    this.graph.audioElement.addEventListener("ended", () => void this.handleEnded());
    this.graph.audioElement.addEventListener("timeupdate", () => void this.handleTimeUpdate());
    this.graph.audioElement.addEventListener("pause", () => {
      this.playing = false;
      this.mediaSession.updatePlaybackState("paused");
      this.emitChanged();
    });
    this.graph.audioElement.addEventListener("play", () => {
      this.playing = true;
      this.mediaSession.updatePlaybackState("playing");
      this.emitChanged();
    });
    this.analysisQueue.addEventListener("change", () => void this.retryWaitingTrack());
    this.mediaSession.installHandlers({
      play: () => this.playCurrent(),
      pause: () => this.pause(),
      stop: () => this.stop(),
      previousTrack: () => this.previous(),
      nextTrack: () => this.next(),
      seekTo: (seconds) => this.seekTo(seconds),
      seekBy: (seconds) => this.seekBy(seconds),
    });
  }

  snapshot(): PlayerSnapshot {
    return {
      currentTrack: this.currentTrack,
      currentItem: this.currentItem,
      playing: this.playing,
      waitingForAnalysis: this.waitingTrackId !== null,
      currentTimeSeconds: this.graph.audioElement.currentTime || 0,
      durationSeconds: this.currentTrack?.durationSeconds ?? this.graph.audioElement.duration ?? 0,
      gainDB: this.gainDB,
      message: this.recovery.getMessage(),
    };
  }

  async playCurrent(allowUnanalyzed = false): Promise<void> {
    const snapshot = await this.queue.snapshot();
    let currentItem = snapshot.currentItem;
    if (!currentItem && snapshot.items.length > 0) {
      await this.queue.setCurrent(snapshot.items[0].id, snapshot.currentTimeSeconds);
      currentItem = snapshot.items[0];
    }
    if (!currentItem) return;
    await this.playQueueItem(currentItem, snapshot.currentTimeSeconds, allowUnanalyzed);
  }

  async playItem(itemId: string, startTimeSeconds = 0, allowUnanalyzed = false): Promise<void> {
    const snapshot = await this.queue.snapshot();
    const item = snapshot.items.find((candidate) => candidate.id === itemId);
    if (!item) return;
    await this.queue.setCurrent(item.id, startTimeSeconds);
    await this.playQueueItem(item, startTimeSeconds, allowUnanalyzed);
  }

  async pause(): Promise<void> {
    this.graph.audioElement.pause();
    await this.persistence.persistCurrentTime(this.graph.audioElement.currentTime || 0, true);
  }

  async stop(): Promise<void> {
    this.graph.audioElement.pause();
    this.graph.audioElement.currentTime = 0;
    await this.persistence.persistCurrentTime(0, true);
    this.mediaSession.updatePlaybackState("none");
    this.emitChanged();
  }

  async next(): Promise<void> {
    const next = await this.queue.nextManual();
    if (!next) {
      await this.stop();
      return;
    }
    await this.playQueueItem(next, 0);
  }

  async previous(): Promise<void> {
    const previous = await this.queue.previous();
    if (!previous) {
      await this.seekTo(0);
      return;
    }
    await this.playQueueItem(previous, 0);
  }

  async seekBy(deltaSeconds: number): Promise<void> {
    await this.seekTo((this.graph.audioElement.currentTime || 0) + deltaSeconds);
  }

  async seekTo(seconds: number): Promise<void> {
    const duration = this.graph.audioElement.duration;
    const bounded = Number.isFinite(duration)
      ? Math.min(Math.max(0, seconds), duration)
      : Math.max(0, seconds);
    this.graph.audioElement.currentTime = bounded;
    await this.persistence.persistCurrentTime(bounded, true);
    this.mediaSession.updatePosition(this.currentTrack?.durationSeconds ?? 0, bounded);
    this.emitChanged();
  }

  async persistPositionNow(): Promise<void> {
    await this.persistence.persistCurrentTime(this.graph.audioElement.currentTime || 0, true);
  }

  private async playQueueItem(
    item: QueueItemRecord,
    startTimeSeconds: number,
    allowUnanalyzed = false,
  ): Promise<void> {
    const track = await this.tracks.require(item.trackId);
    this.recovery.clear();
    this.waitingTrackId = null;

    if (track.analysisState !== "ready" || track.integratedLUFS === null) {
      this.analysisQueue.enqueue(track.id, true);
      if (!allowUnanalyzed) {
        this.waitingTrackId = track.id;
        this.currentTrack = track;
        this.currentItem = item;
        this.recovery.setFailure("解析完了を待っています。");
        this.emitChanged();
        return;
      }
      this.gainDB = 0;
    } else {
      this.gainDB = calculateGainDB(track.integratedLUFS);
    }

    try {
      await this.graph.ensureStarted();
      this.graph.setLinearGain(dbToLinear(this.gainDB));
      const file = await this.store.getTrackFile(track.opfsFileName);
      this.replaceObjectUrl(URL.createObjectURL(file));
      this.graph.audioElement.src = this.objectUrl ?? "";
      this.graph.audioElement.currentTime = Math.min(startTimeSeconds, track.durationSeconds);
      this.currentTrack = track;
      this.currentItem = item;
      this.mediaSession.updateTrack(track, this.graph.audioElement.currentTime);
      await this.tracks.touchPlayed(track.id);
      await this.graph.audioElement.play();
      await this.queue.setCurrent(item.id, this.graph.audioElement.currentTime);
    } catch (error) {
      this.recovery.setFailure("再生できませんでした。");
      this.mediaSession.updatePlaybackState("none");
      throw new AppError("PLAYBACK_FAILED", "Playback failed.", { cause: error });
    } finally {
      this.emitChanged();
    }
  }

  private async retryWaitingTrack(): Promise<void> {
    if (!this.waitingTrackId || !this.currentItem) return;
    const track = await this.tracks.get(this.waitingTrackId);
    if (track?.analysisState === "ready") {
      await this.playQueueItem(this.currentItem, 0);
    } else if (track?.analysisState === "failed") {
      this.recovery.setFailure("解析失敗のため、自動では未調整再生しません。");
      this.waitingTrackId = null;
      this.emitChanged();
    }
  }

  private async handleEnded(): Promise<void> {
    const next = await this.queue.nextAfterEnd();
    if (!next) {
      this.playing = false;
      this.mediaSession.updatePlaybackState("none");
      this.emitChanged();
      return;
    }
    try {
      await this.playQueueItem(next, 0);
    } catch {
      this.recovery.setFailure("次の曲を再生できませんでした。");
      this.emitChanged();
    }
  }

  private async handleTimeUpdate(): Promise<void> {
    const seconds = this.graph.audioElement.currentTime || 0;
    await this.persistence.persistCurrentTime(seconds);
    this.mediaSession.updatePosition(this.currentTrack?.durationSeconds ?? 0, seconds);
    this.emitChanged();
  }

  private replaceObjectUrl(url: string): void {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = url;
  }

  private emitChanged(): void {
    this.dispatchEvent(new Event("change"));
  }
}
