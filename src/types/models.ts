export type AnalysisState = "pending" | "analyzing" | "ready" | "failed";

export interface TrackRecord {
  id: string;
  displayName: string;
  opfsFileName: string;
  fileSHA256: ArrayBuffer;
  fileSize: number;
  durationSeconds: number;
  sampleRate: number;
  channelCount: 1 | 2;
  bitsPerSample: 16 | 24 | 32;
  sampleFormat: "pcm-int" | "ieee-float";
  integratedLUFS: number | null;
  analysisVersion: number;
  measurementProfileId: string;
  analysisState: AnalysisState;
  analysisProgress: number;
  analysisErrorCode: string | null;
  analysisErrorMessage: string | null;
  importedAt: number;
  updatedAt: number;
  lastPlayedAt: number | null;
}

export interface AnalysisCacheRecord {
  cacheKey: string;
  fileSHA256: ArrayBuffer;
  integratedLUFS: number;
  analysisVersion: number;
  measurementProfileId: string;
  createdAt: number;
  lastUsedAt: number;
}

export interface QueueItemRecord {
  id: string;
  trackId: string;
  addedAt: number;
}

export type RepeatMode = "off" | "all" | "one";

export interface QueueStateRecord {
  id: "active";
  items: QueueItemRecord[];
  currentItemId: string | null;
  currentTimeSeconds: number;
  repeatMode: RepeatMode;
  updatedAt: number;
}

export interface SettingsRecord {
  id: "settings";
  keepScreenAwakeWhilePlaying: boolean;
  showTechnicalDetails: boolean;
  confirmTrackDeletion: boolean;
  lastLibrarySort: "imported-desc" | "name-asc" | "name-desc";
}

export interface StorageSummary {
  trackCount: number;
  wavBytes: number;
  readyCount: number;
  pendingCount: number;
  failedCount: number;
  analysisCacheCount: number;
  analysisCacheApproxBytes: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  persisted: boolean | null;
  tempFileCount: number;
  opfsAvailable: boolean;
}

export interface IntegrityIssue {
  id: string;
  severity: "info" | "warning" | "error";
  message: string;
  repairHint: string;
}
