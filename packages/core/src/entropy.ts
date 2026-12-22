/**
 * Strength math: how many bits a recipe guarantees against an attacker who knows
 * Passtivus, the settings and every pool (PLAN.md §5). Strength belongs to the
 * settings, never to one particular output, so nothing here sees a passphrase.
 */

export type PartKind =
  "canon" | "words" | "lines" | "overlap" | "digits" | "symbols" | "spots" | "caps";

/** One independent, uniform choice, or several alike. */
export interface StrengthPart {
  readonly kind: PartKind;
  /** For a strength breakdown, such as "2 random digits, each 1 of 10". */
  readonly label: string;
  /** Negative for "overlap", which takes away what the other parts count twice. */
  readonly bits: number;
}

export interface Strength {
  /** The guaranteed strength. Show it through `wholeBits`, never rounded up. */
  readonly bits: number;
  readonly parts: readonly StrengthPart[];
}

/** Below this, generation is refused unless forced. */
export const FLOOR_BITS = 20;

/** Plain tier names. Their show names live with the other jokes, in eggs/. */
export type Tier = "refused" | "weak" | "fair" | "strong" | "very strong";

export function tierFor(bits: number): Tier {
  if (bits >= 80) return "very strong";
  if (bits >= 60) return "strong";
  if (bits >= 40) return "fair";
  if (bits >= FLOOR_BITS) return "weak";
  return "refused"; // also where NaN ends up
}

/** Bits as shown to people: rounded down, so the display never overstates. */
export function wholeBits(bits: number): number {
  return Math.floor(bits);
}

/** Bits in `count` independent, uniform picks from `size` choices. */
export function pickBits(size: number, count = 1): number {
  return count === 0 ? 0 : count * Math.log2(size);
}

/** How many ways there are to choose `count` of `size` things. */
export function combinations(size: number, count: number): number {
  let result = 1;
  // Each step is itself a binomial coefficient, so the division is always exact
  // (up to 2^53; past that the rounding is far too small to matter in bits).
  for (let i = 1; i <= count; i++) result = (result * (size - count + i)) / i;
  return result;
}

/** What it costs that up to `ways` different picks give the same result. */
export function overlapPart(ways: number, things: string): StrengthPart | undefined {
  if (ways === 1) return undefined;
  const label = `up to ${ways.toLocaleString("en-US")} sets of ${things} can read the same`;
  return { kind: "overlap", label, bits: -Math.log2(ways) };
}

/** Adds up independent parts, leaving out any that contribute no choice at all. */
export function totalStrength(parts: readonly (StrengthPart | undefined)[]): Strength {
  const present = parts.filter((part) => part !== undefined);
  return { bits: present.reduce((sum, part) => sum + part.bits, 0), parts: present };
}
