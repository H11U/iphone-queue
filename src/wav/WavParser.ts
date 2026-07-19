import { IMPORT_CONFIG } from "../constants/config";
import { AppError } from "../types/errors";
import { readBlobAsArrayBuffer } from "../utils/blob";
import type { SampleFormat, WavMetadata } from "./WavTypes";

const RIFF = "RIFF";
const WAVE = "WAVE";
const FMT = "fmt ";
const DATA = "data";
const WAVE_FORMAT_PCM = 0x0001;
const WAVE_FORMAT_IEEE_FLOAT = 0x0003;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;
const PCM_SUBFORMAT_PREFIX = "0100000000001000800000aa00389b71";
const FLOAT_SUBFORMAT_PREFIX = "0300000000001000800000aa00389b71";

interface FormatChunk {
  audioFormat: number;
  channelCount: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bitsPerSample: number;
  sampleFormat: SampleFormat;
}

function ascii(view: DataView, offset: number, length: number): string {
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(view.getUint8(offset + index));
  }
  return value;
}

async function readRange(blob: Blob, start: number, length: number): Promise<DataView> {
  const end = start + length;
  if (start < 0 || end > blob.size) {
    throw new AppError("CORRUPTED_WAV", "WAV chunk extends beyond the file size.");
  }
  try {
    const buffer = await readBlobAsArrayBuffer(blob.slice(start, end));
    return new DataView(buffer);
  } catch (error) {
    throw new AppError("FILE_READ_FAILED", "Failed to read WAV chunk.", { cause: error });
  }
}

function parseSubFormat(view: DataView, offset: number): SampleFormat {
  const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, 16);
  const hex = Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  if (hex === PCM_SUBFORMAT_PREFIX) return "pcm-int";
  if (hex === FLOAT_SUBFORMAT_PREFIX) return "ieee-float";
  throw new AppError("UNSUPPORTED_WAV_FORMAT", "Unsupported WAVE_FORMAT_EXTENSIBLE subFormat.");
}

function parseFormatChunk(view: DataView): FormatChunk {
  if (view.byteLength < 16) {
    throw new AppError("CORRUPTED_WAV", "fmt chunk is too small.");
  }
  const audioFormat = view.getUint16(0, true);
  const channelCount = view.getUint16(2, true);
  const sampleRate = view.getUint32(4, true);
  const byteRate = view.getUint32(8, true);
  const blockAlign = view.getUint16(12, true);
  const bitsPerSample = view.getUint16(14, true);
  let sampleFormat: SampleFormat;

  if (audioFormat === WAVE_FORMAT_PCM) {
    sampleFormat = "pcm-int";
  } else if (audioFormat === WAVE_FORMAT_IEEE_FLOAT) {
    sampleFormat = "ieee-float";
  } else if (audioFormat === WAVE_FORMAT_EXTENSIBLE) {
    if (view.byteLength < 40 || view.getUint16(16, true) < 22) {
      throw new AppError("CORRUPTED_WAV", "Extensible WAV fmt chunk is incomplete.");
    }
    sampleFormat = parseSubFormat(view, 24);
  } else {
    throw new AppError("UNSUPPORTED_WAV_FORMAT", "Compressed WAV formats are not supported.");
  }

  if (channelCount !== 1 && channelCount !== 2) {
    throw new AppError(
      "UNSUPPORTED_CHANNEL_COUNT",
      "Only mono and stereo WAV files are supported.",
    );
  }
  if (bitsPerSample !== 16 && bitsPerSample !== 24 && bitsPerSample !== 32) {
    throw new AppError(
      "UNSUPPORTED_WAV_FORMAT",
      "Only 16, 24, and 32-bit WAV files are supported.",
    );
  }
  if (sampleFormat === "ieee-float" && bitsPerSample !== 32) {
    throw new AppError("UNSUPPORTED_WAV_FORMAT", "Only Float32 WAV files are supported.");
  }

  const expectedBlockAlign = channelCount * (bitsPerSample / 8);
  if (blockAlign !== expectedBlockAlign) {
    throw new AppError("CORRUPTED_WAV", "blockAlign does not match channel count and bit depth.");
  }
  if (byteRate !== sampleRate * blockAlign) {
    throw new AppError("CORRUPTED_WAV", "byteRate does not match sample rate and blockAlign.");
  }

  return {
    audioFormat,
    channelCount,
    sampleRate,
    byteRate,
    blockAlign,
    bitsPerSample,
    sampleFormat,
  };
}

export async function parseWavMetadata(blob: Blob): Promise<WavMetadata> {
  if (blob.size < 44) {
    throw new AppError("INVALID_RIFF", "WAV file is too small.");
  }
  const header = await readRange(blob, 0, 12);
  if (ascii(header, 0, 4) !== RIFF || ascii(header, 8, 4) !== WAVE) {
    throw new AppError("INVALID_RIFF", "Missing RIFF/WAVE signature.");
  }

  let offset = 12;
  let format: FormatChunk | null = null;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= blob.size) {
    const chunkHeader = await readRange(blob, offset, 8);
    const chunkId = ascii(chunkHeader, 0, 4);
    const chunkSize = chunkHeader.getUint32(4, true);
    const chunkDataOffset = offset + 8;
    const nextOffset = chunkDataOffset + chunkSize + (chunkSize % 2);

    if (nextOffset > blob.size + 1) {
      throw new AppError("CORRUPTED_WAV", "Chunk size exceeds file size.");
    }

    if (chunkId === FMT) {
      const fmtView = await readRange(blob, chunkDataOffset, chunkSize);
      format = parseFormatChunk(fmtView);
    } else if (chunkId === DATA) {
      dataOffset = chunkDataOffset;
      dataSize = chunkSize;
      if (format) break;
    }

    offset = nextOffset;
  }

  if (!format) {
    throw new AppError("CORRUPTED_WAV", "fmt chunk was not found.");
  }
  if (dataOffset < 0 || dataSize <= 0) {
    throw new AppError("CORRUPTED_WAV", "data chunk was not found.");
  }
  if (dataSize % format.blockAlign !== 0) {
    throw new AppError("CORRUPTED_WAV", "data chunk is not aligned to complete frames.");
  }

  const totalFrames = dataSize / format.blockAlign;
  return {
    durationSeconds: totalFrames / format.sampleRate,
    sampleRate: format.sampleRate,
    channelCount: format.channelCount as 1 | 2,
    bitsPerSample: format.bitsPerSample as 16 | 24 | 32,
    sampleFormat: format.sampleFormat,
    blockAlign: format.blockAlign,
    byteRate: format.byteRate,
    dataOffset,
    dataSize,
    totalFrames,
  };
}

export function isWavCandidate(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  return (
    IMPORT_CONFIG.acceptedExtensions.some((extension) => lowerName.endsWith(extension)) ||
    (IMPORT_CONFIG.acceptedMimeTypes as readonly string[]).includes(file.type)
  );
}
