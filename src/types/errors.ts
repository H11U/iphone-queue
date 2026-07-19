export type AppErrorCode =
  | "NOT_WAV"
  | "INVALID_RIFF"
  | "UNSUPPORTED_WAV_FORMAT"
  | "UNSUPPORTED_CHANNEL_COUNT"
  | "CORRUPTED_WAV"
  | "FILE_READ_FAILED"
  | "OPFS_UNAVAILABLE"
  | "OPFS_WRITE_FAILED"
  | "OPFS_DELETE_FAILED"
  | "INDEXEDDB_FAILED"
  | "HASH_FAILED"
  | "ANALYSIS_FAILED"
  | "LOUDNESS_UNMEASURABLE"
  | "AUDIO_CONTEXT_FAILED"
  | "PLAYBACK_FAILED"
  | "STORAGE_FULL"
  | "TRACK_NOT_FOUND";

export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
  }
}

const ERROR_MESSAGES: Record<AppErrorCode, string> = {
  NOT_WAV: "WAVファイルだけを追加できます。",
  INVALID_RIFF: "RIFF/WAVE形式として読み取れません。",
  UNSUPPORTED_WAV_FORMAT: "このWAV形式には対応していません。",
  UNSUPPORTED_CHANNEL_COUNT: "monoまたはstereoのWAVだけに対応しています。",
  CORRUPTED_WAV: "WAVのチャンク構造が壊れている可能性があります。",
  FILE_READ_FAILED: "ファイルを読み取れませんでした。",
  OPFS_UNAVAILABLE: "このブラウザではOPFSを利用できません。",
  OPFS_WRITE_FAILED: "WAVをローカル保存できませんでした。",
  OPFS_DELETE_FAILED: "WAVを削除できませんでした。",
  INDEXEDDB_FAILED: "IndexedDBへ保存できませんでした。",
  HASH_FAILED: "SHA-256を計算できませんでした。",
  ANALYSIS_FAILED: "LUFS解析に失敗しました。",
  LOUDNESS_UNMEASURABLE: "無音などのためIntegrated LUFSを測定できません。",
  AUDIO_CONTEXT_FAILED: "音声再生の初期化に失敗しました。",
  PLAYBACK_FAILED: "再生できませんでした。",
  STORAGE_FULL: "保存容量が不足している可能性があります。",
  TRACK_NOT_FOUND: "曲が見つかりません。",
};

export function getUserMessageForError(error: unknown): string {
  if (error instanceof AppError) {
    return ERROR_MESSAGES[error.code];
  }
  return "処理中にエラーが発生しました。";
}
