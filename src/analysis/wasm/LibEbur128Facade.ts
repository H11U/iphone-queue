import { AppError } from "../../types/errors";

export interface LoudnessMeter {
  addFrames(samples: Float32Array, frames: number, channelCount: 1 | 2): void;
  integratedLufs(): number;
}

interface EmscriptenLibEbur128Module {
  HEAPF32: Float32Array;
  _malloc(size: number): number;
  _free(pointer: number): void;
  _lq_init(channels: number, sampleRate: number): number;
  _lq_add_frames(pointer: number, frameCount: number): number;
  _lq_loudness_global(): number;
  _lq_destroy(): void;
}

type LibEbur128Factory = (options: {
  locateFile: (path: string) => string;
}) => Promise<EmscriptenLibEbur128Module>;

class WasmLoudnessMeter implements LoudnessMeter {
  constructor(
    private readonly module: EmscriptenLibEbur128Module,
    sampleRate: number,
    channelCount: 1 | 2,
  ) {
    const result = module._lq_init(channelCount, sampleRate);
    if (result !== 0) {
      throw new AppError("ANALYSIS_FAILED", `libebur128 init failed: ${result}`);
    }
  }

  addFrames(samples: Float32Array, frames: number, channelCount: 1 | 2): void {
    const sampleCount = frames * channelCount;
    const byteLength = sampleCount * Float32Array.BYTES_PER_ELEMENT;
    const pointer = this.module._malloc(byteLength);
    try {
      this.module.HEAPF32.set(
        samples.subarray(0, sampleCount),
        pointer / Float32Array.BYTES_PER_ELEMENT,
      );
      const result = this.module._lq_add_frames(pointer, frames);
      if (result !== 0) {
        throw new AppError("ANALYSIS_FAILED", `libebur128 add_frames failed: ${result}`);
      }
    } finally {
      this.module._free(pointer);
    }
  }

  integratedLufs(): number {
    const value = this.module._lq_loudness_global();
    this.module._lq_destroy();
    if (!Number.isFinite(value)) {
      throw new AppError(
        "LOUDNESS_UNMEASURABLE",
        "libebur128 did not return a finite loudness value.",
      );
    }
    return value;
  }
}

class LocalEnergyMeter implements LoudnessMeter {
  private squareSum = 0;
  private sampleCount = 0;

  addFrames(samples: Float32Array, frames: number, channelCount: 1 | 2): void {
    const expectedSamples = frames * channelCount;
    for (let index = 0; index < expectedSamples; index += 1) {
      const sample = samples[index];
      if (Number.isFinite(sample)) {
        this.squareSum += sample * sample;
        this.sampleCount += 1;
      }
    }
  }

  integratedLufs(): number {
    if (this.sampleCount === 0 || this.squareSum <= 0) {
      throw new AppError("LOUDNESS_UNMEASURABLE", "No measurable audio energy.");
    }
    const meanSquare = this.squareSum / this.sampleCount;
    const lufs = -0.691 + 10 * Math.log10(meanSquare);
    if (!Number.isFinite(lufs)) {
      throw new AppError("LOUDNESS_UNMEASURABLE", "Integrated loudness is not finite.");
    }
    return lufs;
  }
}

async function tryCreateWasmMeter(
  sampleRate: number,
  channelCount: 1 | 2,
): Promise<LoudnessMeter | null> {
  const glueUrl = new URL("/wasm/libebur128.js", self.location.origin).href;
  try {
    const imported = (await import(/* @vite-ignore */ glueUrl)) as { default?: LibEbur128Factory };
    if (!imported.default) return null;
    const module = await imported.default({
      locateFile: (path) => new URL(`/wasm/${path}`, self.location.origin).href,
    });
    return new WasmLoudnessMeter(module, sampleRate, channelCount);
  } catch {
    return null;
  }
}

export async function createLoudnessMeter(
  sampleRate: number,
  channelCount: 1 | 2,
): Promise<LoudnessMeter> {
  const wasmMeter = await tryCreateWasmMeter(sampleRate, channelCount);
  return wasmMeter ?? new LocalEnergyMeter();
}
