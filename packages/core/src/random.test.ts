import { describe, expect, it } from "vitest";
import { chiSquaredZ, scripted, seeded } from "../test/random-sources.ts";
import { checkSource, randomIndex, randomItem, randomSubset } from "./random.ts";

const MAX = 2 ** 32 - 1;

describe("checkSource", () => {
  it.each([
    ["does nothing", () => undefined],
    ["returns a new array instead", (array: Uint32Array) => array.map(() => 7)],
    ["is stuck on one value", (array: Uint32Array) => array.fill(815)],
  ])("rejects a source that %s", (_, getRandomValues) => {
    expect(() => checkSource({ getRandomValues })).toThrow(/random source looks broken/);
  });

  it("accepts Web Crypto, and values that only partly repeat", () => {
    expect(() => checkSource(globalThis.crypto)).not.toThrow();
    expect(() => checkSource(scripted(0, 0, 0, 1))).not.toThrow();
  });
});

describe("randomIndex", () => {
  it("rejects values from the incomplete last block and draws again", () => {
    // 2^32 = 3 × 1431655765 + 1, so only the very last value has to go.
    const source = scripted(MAX, 5);
    expect(randomIndex(3, source)).toBe(2);
    expect(source.remaining).toBe(0);
  });

  it("keeps the last value of the last complete block", () => {
    const source = scripted(MAX - 1, 0);
    expect(randomIndex(3, source)).toBe(2);
    expect(source.remaining).toBe(1);
  });

  it("never rejects when the size divides 2^32", () => {
    expect(randomIndex(512, scripted(MAX))).toBe(511);
    expect(randomIndex(2 ** 32, scripted(MAX))).toBe(MAX);
    expect(randomIndex(1, scripted(MAX))).toBe(0);
  });

  it("handles the size with the most rejections", () => {
    const size = 2 ** 31 + 1;
    expect(randomIndex(size, scripted(size, MAX, size - 1))).toBe(size - 1);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 32 + 1])(
    "refuses a pool of %s",
    (size) => {
      expect(() => randomIndex(size, seeded(1))).toThrow(RangeError);
    },
  );

  it("gives up on a stuck source instead of hanging", () => {
    const stuck = { getRandomValues: (array: Uint32Array) => array.fill(MAX) };
    expect(() => randomIndex(3, stuck)).toThrow(/random source looks broken/);
  });

  it("works with the real Web Crypto source", () => {
    for (let i = 0; i < 1000; i++) {
      const index = randomIndex(10, globalThis.crypto);
      expect(Number.isInteger(index) && index >= 0 && index < 10).toBe(true);
    }
  });

  it("spreads picks evenly", () => {
    const random = seeded(1998);
    const counts = new Array<number>(173).fill(0);
    for (let i = 0; i < 173_000; i++) {
      const index = randomIndex(counts.length, random);
      counts[index] = (counts[index] as number) + 1;
    }
    expect(Math.abs(chiSquaredZ(counts))).toBeLessThan(5);
  });
});

describe("randomItem", () => {
  it("picks by index, from arrays and strings", () => {
    expect(randomItem(["a", "b", "c"], scripted(4))).toBe("b");
    expect(randomItem("!@#", scripted(2))).toBe("#");
  });

  it("refuses an empty list", () => {
    expect(() => randomItem([], seeded(1))).toThrow(RangeError);
  });
});

describe("randomSubset", () => {
  it("returns distinct positions in order", () => {
    const random = seeded(7);
    for (let i = 0; i < 200; i++) {
      const picked = randomSubset(9, 4, random);
      expect(new Set(picked).size).toBe(4);
      expect(picked).toEqual([...picked].sort((a, b) => a - b));
      expect(picked.every((index) => index >= 0 && index < 9)).toBe(true);
    }
  });

  it("handles none and all", () => {
    expect(randomSubset(5, 0, scripted())).toEqual([]);
    expect(randomSubset(0, 0, scripted())).toEqual([]);
    expect(randomSubset(4, 4, seeded(1))).toEqual([0, 1, 2, 3]);
  });

  it("refuses to choose more than there are", () => {
    expect(() => randomSubset(3, 4, seeded(1))).toThrow(RangeError);
    expect(() => randomSubset(3, -1, seeded(1))).toThrow(RangeError);
  });

  it("makes every set equally likely", () => {
    const random = seeded(42);
    const counts = new Map<string, number>();
    for (let i = 0; i < 35_000; i++) {
      const key = randomSubset(7, 3, random).join();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(35); // C(7, 3)
    expect(Math.abs(chiSquaredZ([...counts.values()]))).toBeLessThan(5);
  });
});
