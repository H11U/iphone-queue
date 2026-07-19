import { AppError } from "../types/errors";
import { isWavCandidate, parseWavMetadata } from "./WavParser";
import type { WavMetadata } from "./WavTypes";

export async function validateWavFile(
  file: File | Blob,
  displayName = "audio.wav",
): Promise<WavMetadata> {
  if (file instanceof File && !isWavCandidate(file)) {
    throw new AppError("NOT_WAV", "Only WAV files are accepted.");
  }
  if (!displayName.toLowerCase().endsWith(".wav")) {
    throw new AppError("NOT_WAV", "Only WAV files are accepted.");
  }
  return parseWavMetadata(file);
}
