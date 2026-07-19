import { APP_META } from "../constants/config";
import type { TrackRecord } from "../types/models";

export interface MediaSessionHandlers {
  play: () => void | Promise<void>;
  pause: () => void | Promise<void>;
  stop: () => void | Promise<void>;
  previousTrack: () => void | Promise<void>;
  nextTrack: () => void | Promise<void>;
  seekTo: (seconds: number) => void | Promise<void>;
  seekBy: (seconds: number) => void | Promise<void>;
}

export class MediaSessionController {
  installHandlers(handlers: MediaSessionHandlers): void {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.setActionHandler("play", () => void handlers.play());
    navigator.mediaSession.setActionHandler("pause", () => void handlers.pause());
    navigator.mediaSession.setActionHandler("stop", () => void handlers.stop());
    navigator.mediaSession.setActionHandler("previoustrack", () => void handlers.previousTrack());
    navigator.mediaSession.setActionHandler("nexttrack", () => void handlers.nextTrack());
    navigator.mediaSession.setActionHandler("seekbackward", () => void handlers.seekBy(-10));
    navigator.mediaSession.setActionHandler("seekforward", () => void handlers.seekBy(10));
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") void handlers.seekTo(details.seekTime);
    });
  }

  updateTrack(track: TrackRecord | null, positionSeconds = 0): void {
    if (!("mediaSession" in navigator)) return;
    if (!track) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.displayName,
      artist: APP_META.name,
      album: "Local WAV Queue",
    });
    this.updatePosition(track.durationSeconds, positionSeconds);
  }

  updatePlaybackState(state: MediaSessionPlaybackState): void {
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = state;
    }
  }

  updatePosition(durationSeconds: number, positionSeconds: number): void {
    if (!("mediaSession" in navigator) || !("setPositionState" in navigator.mediaSession)) return;
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
    navigator.mediaSession.setPositionState({
      duration: durationSeconds,
      position: Math.min(Math.max(positionSeconds, 0), durationSeconds),
      playbackRate: 1,
    });
  }
}
