import { describe, expect, it } from "vitest";
import { calculateGainDB, dbToLinear } from "../../src/audio/GainCalculator";

describe("GainCalculator", () => {
  it("only attenuates tracks louder than -14 LUFS", () => {
    expect(calculateGainDB(-8)).toBe(-6);
    expect(calculateGainDB(-11)).toBe(-3);
    expect(calculateGainDB(-14)).toBe(0);
    expect(calculateGainDB(-16)).toBe(0);
    expect(calculateGainDB(-22)).toBe(0);
  });

  it("never creates a linear gain above 1", () => {
    for (const lufs of [-8, -11, -14, -16, -80]) {
      expect(dbToLinear(calculateGainDB(lufs))).toBeLessThanOrEqual(1);
    }
  });

  it("rejects non-finite input", () => {
    expect(() => calculateGainDB(Number.NaN)).toThrow();
    expect(() => calculateGainDB(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => dbToLinear(Number.NEGATIVE_INFINITY)).toThrow();
  });
});
