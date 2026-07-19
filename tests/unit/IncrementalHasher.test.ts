import { describe, expect, it } from "vitest";
import { IncrementalSha256, hashBlob } from "../../src/import/IncrementalHasher";
import { bytesToHex } from "../../src/utils/bytes";

describe("IncrementalSha256", () => {
  it("matches known SHA-256 vectors", () => {
    expect(bytesToHex(new IncrementalSha256().digest())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    const hasher = new IncrementalSha256();
    hasher.update(new TextEncoder().encode("abc"));
    expect(bytesToHex(hasher.digest())).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is stable across chunk boundaries", () => {
    const oneShot = new IncrementalSha256().update(new TextEncoder().encode("same-data")).digest();
    const chunked = new IncrementalSha256()
      .update(new TextEncoder().encode("same"))
      .update(new TextEncoder().encode("-"))
      .update(new TextEncoder().encode("data"))
      .digest();
    expect(bytesToHex(chunked)).toBe(bytesToHex(oneShot));
  });

  it("hashes Blob chunks without requiring one full input buffer", async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])]);
    const one = await hashBlob(blob, { chunkSizeBytes: 2 });
    const two = await hashBlob(blob, { chunkSizeBytes: 5 });
    expect(bytesToHex(one)).toBe(bytesToHex(two));
  });
});
