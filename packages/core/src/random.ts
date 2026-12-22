/**
 * Unbiased random choices. This is the only place core turns random bits into
 * decisions, so everything else inherits its guarantees (PLAN.md §5, rules 1–2).
 */

/**
 * Where random bits come from: pass `globalThis.crypto`, in Node and in browsers.
 * It is a parameter so tests can be deterministic. Apps must never expose it as a
 * seed or any other user-facing setting.
 */
export interface RandomSource {
  getRandomValues(array: Uint32Array<ArrayBuffer>): unknown;
}

const UINT32_RANGE = 2 ** 32;

/**
 * Fewer than half of all draws are ever rejected, so a working source fails this
 * many times in a row with probability below 2^-128.
 */
const MAX_DRAWS = 128;

/**
 * Throws if a source leaves the array untouched or repeats a single value. Without
 * this, every pick would be the same, at full claimed strength. Call it once per
 * passphrase, before the first pick.
 *
 * It can't tell good randomness from bad: that is what Web Crypto is for. A
 * working source fails it with probability 2^-96.
 */
export function checkSource(random: RandomSource): void {
  const sample = new Uint32Array(4);
  random.getRandomValues(sample);
  if (sample.every((value) => value === sample[0])) {
    throw new Error("The random source looks broken: it keeps returning the same value");
  }
}

/** A uniformly random integer in [0, size). */
export function randomIndex(size: number, random: RandomSource): number {
  if (!Number.isInteger(size) || size < 1 || size > UINT32_RANGE) {
    throw new RangeError(`Can't pick from ${size} choices`);
  }
  // `value % size` alone would favor small results whenever size doesn't divide
  // 2^32. Rejecting the incomplete last block leaves every result equally likely.
  const limit = UINT32_RANGE - (UINT32_RANGE % size);
  const buffer = new Uint32Array(1);
  for (let draw = 0; draw < MAX_DRAWS; draw++) {
    random.getRandomValues(buffer);
    const value = buffer[0] as number;
    if (value < limit) return value % size;
  }
  throw new Error("The random source looks broken: it keeps returning out-of-range values");
}

/** A uniformly random element of a non-empty list. */
export function randomItem<T>(items: ArrayLike<T>, random: RandomSource): T {
  return items[randomIndex(items.length, random)] as T;
}

/**
 * A uniformly random set of `count` distinct integers from [0, size), in
 * ascending order. Each of the C(size, count) sets is equally likely.
 */
export function randomSubset(size: number, count: number, random: RandomSource): number[] {
  if (!Number.isInteger(size) || !Number.isInteger(count) || count < 0 || count > size) {
    throw new RangeError(`Can't choose ${count} of ${size}`);
  }
  // Partial Fisher–Yates: every ordered selection is equally likely, and every
  // set has the same number of orderings, so sorting keeps the sets uniform.
  const items = Array.from({ length: size }, (_, index) => index);
  for (let i = 0; i < count; i++) {
    const j = i + randomIndex(size - i, random);
    const picked = items[j] as number;
    items[j] = items[i] as number;
    items[i] = picked;
  }
  return items.slice(0, count).sort((a, b) => a - b);
}
