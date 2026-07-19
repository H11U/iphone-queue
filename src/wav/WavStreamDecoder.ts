import { IMPORT_CONFIG } from "../constants/config";
import { readBlobAsArrayBuffer } from "../utils/blob";
import type { PcmChunk, WavMetadata } from "./WavTypes";

function int24(view: DataView, offset: number): number {
  const value =
    view.getUint8(offset) | (view.getUint8(offset + 1) << 8) | (view.getUint8(offset + 2) << 16);
  return value & 0x800000 ? value | 0xff000000 : value;
}

function decodeSample(
  view: DataView,
  byteOffset: number,
  bitsPerSample: 16 | 24 | 32,
  float: boolean,
): number {
  if (float) {
    const value = view.getFloat32(byteOffset, true);
    return Number.isFinite(value) ? value : 0;
  }
  if (bitsPerSample === 16) return view.getInt16(byteOffset, true) / 32768;
  if (bitsPerSample === 24) return int24(view, byteOffset) / 8388608;
  return view.getInt32(byteOffset, true) / 2147483648;
}

export async function* streamPcmChunks(
  blob: Blob,
  metadata: WavMetadata,
  signal?: AbortSignal,
): AsyncGenerator<PcmChunk> {
  const bytesPerSample = metadata.bitsPerSample / 8;
  const framesPerChunk = Math.max(
    1,
    Math.floor(IMPORT_CONFIG.chunkSizeBytes / metadata.blockAlign),
  );
  const chunkBytes = framesPerChunk * metadata.blockAlign;
  let byteOffset = metadata.dataOffset;
  const dataEnd = metadata.dataOffset + metadata.dataSize;
  let processedFrames = 0;

  while (byteOffset < dataEnd) {
    signal?.throwIfAborted();
    const end = Math.min(byteOffset + chunkBytes, dataEnd);
    const buffer = await readBlobAsArrayBuffer(blob.slice(byteOffset, end));
    const view = new DataView(buffer);
    const frames = view.byteLength / metadata.blockAlign;
    const samples = new Float32Array(frames * metadata.channelCount);
    let sampleIndex = 0;

    for (let frame = 0; frame < frames; frame += 1) {
      const frameOffset = frame * metadata.blockAlign;
      for (let channel = 0; channel < metadata.channelCount; channel += 1) {
        samples[sampleIndex] = decodeSample(
          view,
          frameOffset + channel * bytesPerSample,
          metadata.bitsPerSample,
          metadata.sampleFormat === "ieee-float",
        );
        sampleIndex += 1;
      }
    }

    processedFrames += frames;
    byteOffset = end;
    yield {
      samples,
      frames,
      processedFrames,
      totalFrames: metadata.totalFrames,
    };
  }
}
