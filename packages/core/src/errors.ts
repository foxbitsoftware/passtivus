import type { Strength } from "./entropy.ts";

/** The settings don't make sense together. The CLI exits with 1. */
export class SettingsError extends Error {
  override readonly name = "SettingsError";
}

/**
 * The settings are valid, but the result would be too weak to hand out without
 * `force`. The CLI exits with 2.
 */
export class RefusedError extends Error {
  override readonly name = "RefusedError";
  readonly strength: Strength;

  constructor(message: string, strength: Strength) {
    super(message);
    this.strength = strength;
  }
}

/** Checks a whole-number setting and returns it. */
export function wholeNumber(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new SettingsError(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}
