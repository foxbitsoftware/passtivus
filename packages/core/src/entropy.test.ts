import { describe, expect, it } from "vitest";
import {
  combinations,
  FLOOR_BITS,
  pickBits,
  type StrengthPart,
  tierFor,
  totalStrength,
  wholeBits,
} from "./entropy.ts";

describe("pickBits", () => {
  it("is log2 of the pool, once per pick", () => {
    expect(pickBits(512)).toBe(9);
    expect(pickBits(512, 8)).toBe(72);
    expect(pickBits(10, 2)).toBeCloseTo(6.644, 3);
  });

  it("gives nothing for no picks or no choice", () => {
    expect(pickBits(10, 0)).toBe(0);
    expect(pickBits(0, 0)).toBe(0);
    expect(pickBits(1, 5)).toBe(0);
  });
});

describe("combinations", () => {
  it("matches known values", () => {
    expect(combinations(5, 0)).toBe(1);
    expect(combinations(5, 1)).toBe(5);
    expect(combinations(8, 3)).toBe(56);
    expect(combinations(5, 5)).toBe(1);
    expect(combinations(52, 5)).toBe(2_598_960);
  });

  it("stays exact and symmetric for larger sizes", () => {
    expect(combinations(50, 25)).toBe(126_410_606_437_752);
    expect(combinations(40, 13)).toBe(combinations(40, 27));
  });
});

describe("tierFor", () => {
  it.each([
    [0, "refused"],
    [19.999, "refused"],
    [FLOOR_BITS, "weak"],
    [39.999, "weak"],
    [40, "fair"],
    [59.999, "fair"],
    [60, "strong"],
    [79.999, "strong"],
    [80, "very strong"],
    [500, "very strong"],
    [Number.NaN, "refused"],
  ])("puts %s bits in the %s tier", (bits, tier) => {
    expect(tierFor(bits)).toBe(tier);
  });
});

describe("wholeBits", () => {
  it("rounds down, so it can't claim a tier the strength doesn't reach", () => {
    expect(wholeBits(19.999)).toBe(19);
    expect(wholeBits(72)).toBe(72);
  });
});

describe("totalStrength", () => {
  it("adds the parts and drops the missing ones", () => {
    const words: StrengthPart = { kind: "words", label: "words", bits: 9 };
    const digits: StrengthPart = { kind: "digits", label: "digits", bits: 3.5 };
    expect(totalStrength([words, undefined, digits])).toEqual({
      bits: 12.5,
      parts: [words, digits],
    });
    expect(totalStrength([])).toEqual({ bits: 0, parts: [] });
  });
});
