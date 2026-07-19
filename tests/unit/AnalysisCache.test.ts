import { describe, expect, it } from "vitest";
import { createAnalysisCacheKey } from "../../src/storage/AnalysisCacheRepository";

const sha = new Uint8Array(32);
sha[0] = 42;

describe("analysis cache keys", () => {
  it("depends on SHA, analysis version, and measurement profile", () => {
    const base = createAnalysisCacheKey({
      fileSHA256: sha,
      analysisVersion: 1,
      measurementProfileId: "profile-a",
    });
    expect(base).toBe(
      createAnalysisCacheKey({
        fileSHA256: sha,
        analysisVersion: 1,
        measurementProfileId: "profile-a",
      }),
    );
    expect(base).not.toBe(
      createAnalysisCacheKey({
        fileSHA256: sha,
        analysisVersion: 2,
        measurementProfileId: "profile-a",
      }),
    );
    expect(base).not.toBe(
      createAnalysisCacheKey({
        fileSHA256: sha,
        analysisVersion: 1,
        measurementProfileId: "profile-b",
      }),
    );
  });
});
