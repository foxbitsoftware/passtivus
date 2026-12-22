import { FLOOR_BITS, type Strength, wholeBits } from "./entropy.ts";

/** The settings don't make sense together. The CLI exits with 1. */
export class SettingsError extends Error {
  override readonly name = "SettingsError";
}

/**
 * Too few bits. Or, however many bits it has: a line with nothing random added, or words
 * with nothing to tell them apart.
 */
export type RefusalReason = "too weak" | "bare" | "run together";

/**
 * The settings are valid, but the result would be too weak to hand out without
 * `force`. The CLI exits with 2.
 */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
  readonly strength: Strength;
  readonly reason: RefusalReason;

  constructor(message: string, strength: Strength, reason: RefusalReason = "too weak") {
    super(message);
    this.strength = strength;
    this.reason = reason;
  }
}

/** Checks a whole-number setting and returns it. */
export function wholeNumber(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new SettingsError(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

/** Checks a target strength. */
export function checkTarget(bits: number): void {
  if (!Number.isFinite(bits) || bits <= 0) {
    throw new SettingsError("The target strength must be a number of bits above 0");
  }
}

/** Refuses anything below the floor, unless forced. Returns whether that was needed. */
export function checkFloor(strength: Strength, force: boolean): boolean {
  const belowFloor = strength.bits < FLOOR_BITS;
  if (belowFloor && !force) {
    throw new RefusedError(
      `That's only ${wholeBits(strength.bits)} bits; the minimum is ${FLOOR_BITS}`,
      strength,
    );
  }
  return belowFloor;
}

/** Refuses words that nobody could tell apart, unless forced. */
export function checkTogether(together: boolean, strength: Strength, force: boolean): void {
  if (!together || force) return;
  throw new RefusedError(
    "All lowercase with no separator, nothing shows where one word ends and the next begins",
    strength,
    "run together",
  );
}
