import { describe, expect, it } from "vitest";
import { parseWavMetadata } from "../../src/wav/WavParser";
import { streamPcmChunks } from "../../src/wav/WavStreamDecoder";
import { createWavFixture } from "../fixtures/wav";

describe("WAV parsing", () => {
  it("parses PCM16 mono and stereo", async () => {
    await expect(
      parseWavMetadata(createWavFixture({ channelCount: 1, bitsPerSample: 16 })),
    ).resolves.toMatchObject({
      channelCount: 1,
      bitsPerSample: 16,
      sampleFormat: "pcm-int",
    });
    await expect(
      parseWavMetadata(createWavFixture({ channelCount: 2, bitsPerSample: 16 })),
    ).resolves.toMatchObject({
      channelCount: 2,
      bitsPerSample: 16,
    });
  });

  it("parses PCM24, PCM32, Float32, extensible PCM, and odd unknown chunks", async () => {
    await expect(parseWavMetadata(createWavFixture({ bitsPerSample: 24 }))).resolves.toMatchObject({
      bitsPerSample: 24,
    });
    await expect(parseWavMetadata(createWavFixture({ bitsPerSample: 32 }))).resolves.toMatchObject({
      bitsPerSample: 32,
      sampleFormat: "pcm-int",
    });
    await expect(
      parseWavMetadata(createWavFixture({ bitsPerSample: 32, sampleFormat: "ieee-float" })),
    ).resolves.toMatchObject({ sampleFormat: "ieee-float" });
    await expect(
      parseWavMetadata(createWavFixture({ extensible: true, includeOddUnknownChunk: true })),
    ).resolves.toMatchObject({
      sampleFormat: "pcm-int",
    });
  });

  it("rejects unsupported channel counts and invalid RIFF", async () => {
    await expect(parseWavMetadata(createWavFixture({ channelCount: 3 }))).rejects.toThrow();
    await expect(parseWavMetadata(new Blob([new Uint8Array([1, 2, 3])]))).rejects.toThrow();
  });

  it("streams PCM chunks as Float32 without decoding the whole file", async () => {
    const file = createWavFixture({ frames: 512, bitsPerSample: 24 });
    const metadata = await parseWavMetadata(file);
    let frames = 0;
    for await (const chunk of streamPcmChunks(file, metadata)) {
      frames += chunk.frames;
      expect(chunk.samples).toBeInstanceOf(Float32Array);
    }
    expect(frames).toBe(metadata.totalFrames);
  });
});
