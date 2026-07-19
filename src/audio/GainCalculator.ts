import { TARGET_LUFS } from "../constants/config";
import { AppError } from "../types/errors";

export function calculateGainDB(integratedLUFS: number): number {
  if (!Number.isFinite(integratedLUFS)) {
    throw new AppError("ANALYSIS_FAILED", "Integrated LUFS must be a finite number.");
  }
  return Math.min(0, TARGET_LUFS - integratedLUFS);
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) {
    throw new AppError("ANALYSIS_FAILED", "Gain dB must be a finite number.");
  }
  return Math.pow(10, db / 20);
}

export function describeGain(integratedLUFS: number | null): string {
  if (integratedLUFS === null || !Number.isFinite(integratedLUFS)) return "解析待ち";
  const gainDB = calculateGainDB(integratedLUFS);
  return gainDB < 0 ? `${gainDB.toFixed(1)} dB` : "調整なし";
}
