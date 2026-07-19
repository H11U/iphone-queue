export type SampleFormat = "pcm-int" | "ieee-float";

export interface WavMetadata {
  durationSeconds: number;
  sampleRate: number;
  channelCount: 1 | 2;
  bitsPerSample: 16 | 24 | 32;
  sampleFormat: SampleFormat;
  blockAlign: number;
  byteRate: number;
  dataOffset: number;
  dataSize: number;
  totalFrames: number;
}

export interface PcmChunk {
  samples: Float32Array;
  frames: number;
  processedFrames: number;
  totalFrames: number;
}
