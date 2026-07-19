export interface WavFixtureOptions {
  channelCount?: 1 | 2 | 3;
  sampleRate?: number;
  bitsPerSample?: 16 | 24 | 32;
  sampleFormat?: "pcm-int" | "ieee-float";
  frames?: number;
  includeOddUnknownChunk?: boolean;
  extensible?: boolean;
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function chunk(id: string, payload: Uint8Array): Uint8Array {
  const paddedSize = payload.byteLength + (payload.byteLength % 2);
  const output = new Uint8Array(8 + paddedSize);
  const view = new DataView(output.buffer);
  writeAscii(view, 0, id);
  view.setUint32(4, payload.byteLength, true);
  output.set(payload, 8);
  return output;
}

function createFmtChunk(
  options: Required<Omit<WavFixtureOptions, "includeOddUnknownChunk" | "extensible">> & {
    extensible: boolean;
  },
): Uint8Array {
  const bytesPerSample = options.bitsPerSample / 8;
  const blockAlign = options.channelCount * bytesPerSample;
  const payload = new Uint8Array(options.extensible ? 40 : 16);
  const view = new DataView(payload.buffer);
  view.setUint16(
    0,
    options.extensible ? 0xfffe : options.sampleFormat === "ieee-float" ? 3 : 1,
    true,
  );
  view.setUint16(2, options.channelCount, true);
  view.setUint32(4, options.sampleRate, true);
  view.setUint32(8, options.sampleRate * blockAlign, true);
  view.setUint16(12, blockAlign, true);
  view.setUint16(14, options.bitsPerSample, true);
  if (options.extensible) {
    view.setUint16(16, 22, true);
    view.setUint16(18, options.bitsPerSample, true);
    view.setUint32(20, options.channelCount === 1 ? 0x4 : 0x3, true);
    const guid =
      options.sampleFormat === "ieee-float"
        ? [3, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113]
        : [1, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
    payload.set(guid, 24);
  }
  return chunk("fmt ", payload);
}

function createDataChunk(
  options: Required<Omit<WavFixtureOptions, "includeOddUnknownChunk" | "extensible">>,
): Uint8Array {
  const bytesPerSample = options.bitsPerSample / 8;
  const blockAlign = options.channelCount * bytesPerSample;
  const payload = new Uint8Array(options.frames * blockAlign);
  const view = new DataView(payload.buffer);
  for (let frame = 0; frame < options.frames; frame += 1) {
    for (let channel = 0; channel < options.channelCount; channel += 1) {
      const offset = frame * blockAlign + channel * bytesPerSample;
      const phase = Math.sin((frame / Math.max(1, options.frames)) * Math.PI * 2);
      if (options.sampleFormat === "ieee-float") {
        view.setFloat32(offset, phase * 0.5, true);
      } else if (options.bitsPerSample === 16) {
        view.setInt16(offset, Math.round(phase * 12000), true);
      } else if (options.bitsPerSample === 24) {
        const value = Math.round(phase * 3_000_000);
        view.setUint8(offset, value & 0xff);
        view.setUint8(offset + 1, (value >> 8) & 0xff);
        view.setUint8(offset + 2, (value >> 16) & 0xff);
      } else {
        view.setInt32(offset, Math.round(phase * 900_000_000), true);
      }
    }
  }
  return chunk("data", payload);
}

export function createWavFixture(options: WavFixtureOptions = {}): File {
  const resolved = {
    channelCount: options.channelCount ?? 2,
    sampleRate: options.sampleRate ?? 48_000,
    bitsPerSample: options.bitsPerSample ?? 16,
    sampleFormat: options.sampleFormat ?? "pcm-int",
    frames: options.frames ?? 32,
  };
  const chunks = [
    createFmtChunk({ ...resolved, extensible: options.extensible ?? false }),
    ...(options.includeOddUnknownChunk ? [chunk("JUNK", new Uint8Array([1, 2, 3]))] : []),
    createDataChunk(resolved),
  ];
  const riffPayloadSize = 4 + chunks.reduce((sum, item) => sum + item.byteLength, 0);
  const output = new Uint8Array(8 + riffPayloadSize);
  const view = new DataView(output.buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, riffPayloadSize, true);
  writeAscii(view, 8, "WAVE");
  let offset = 12;
  for (const item of chunks) {
    output.set(item, offset);
    offset += item.byteLength;
  }
  return new File([output], "fixture.wav", { type: "audio/wav" });
}
