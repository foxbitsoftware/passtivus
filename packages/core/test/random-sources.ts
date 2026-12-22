import type { RandomSource } from "../src/random.ts";

/**
 * Random sources for tests only. They live outside src/ so that a predictable
 * source can never be compiled into the package.
 */

/** Returns the given 32-bit values in order, then throws. */
export function scripted(...values: number[]): RandomSource & { readonly remaining: number } {
  let next = 0;
  return {
    get remaining() {
      return values.length - next;
    },
    getRandomValues(array) {
      for (let i = 0; i < array.length; i++) {
        const value = values[next++];
        if (value === undefined) throw new Error("scripted source ran out of values");
        array[i] = value;
      }
    },
  };
}

/** A repeatable stream (mulberry32), so statistical tests can't flake. */
export function seeded(seed: number): RandomSource {
  let state = seed >>> 0;
  return {
    getRandomValues(array) {
      for (let i = 0; i < array.length; i++) {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        array[i] = (t ^ (t >>> 14)) >>> 0;
      }
    },
  };
}

/**
 * How far observed counts are from uniform, in standard deviations of the
 * chi-squared statistic. Fair picks land near 0; past about 5 means bias.
 */
export function chiSquaredZ(counts: readonly number[]): number {
  const expected = counts.reduce((sum, count) => sum + count, 0) / counts.length;
  const statistic = counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
  const freedom = counts.length - 1;
  return (statistic - freedom) / Math.sqrt(2 * freedom);
}
