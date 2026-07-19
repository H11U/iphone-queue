export const APP_META = {
  name: "Loudness Queue",
  shortName: "Loudness",
  description: "iPhone内でWAVを保存し、片方向LUFS調整で即席キュー再生するPWA。",
  version: "0.1.0",
} as const;

export const TARGET_LUFS = -14.0;

export const LOUDNESS_CONFIG = {
  targetLUFS: TARGET_LUFS,
  analysisVersion: 1,
  measurementProfileId: "libebur128-integrated-mono-stereo-v1",
  maximumDeletedTrackCacheEntries: 10_000,
} as const;

export const STORAGE_CONFIG = {
  databaseName: "loudness-queue-db",
  databaseVersion: 1,
  queueStateId: "active",
  settingsId: "settings",
  opfsTracksDirectory: "tracks",
  opfsTempDirectory: "temp",
  fallbackBlobStoreDatabaseName: "loudness-queue-opfs-fallback",
  staleTempFileMaxAgeMs: 24 * 60 * 60 * 1000,
} as const;

export const IMPORT_CONFIG = {
  chunkSizeBytes: 1024 * 1024,
  acceptedExtensions: [".wav"],
  acceptedMimeTypes: ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
} as const;

export const PLAYBACK_CONFIG = {
  positionPersistIntervalMs: 5000,
  seekStepSeconds: 10,
  nextTrackPreloadCount: 1,
} as const;
