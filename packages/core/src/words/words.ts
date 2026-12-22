import { FLOOR_BITS, pickBits, type Strength, totalStrength, wholeBits } from "../entropy.ts";
import { RefusedError, SettingsError, wholeNumber } from "../errors.ts";
import {
  assemble,
  checkSeparator,
  type Extras,
  type ExtrasOptions,
  extrasParts,
  picksLabel,
  plural,
  resolveExtras,
} from "../extras.ts";
import { checkSource, type RandomSource, randomItem } from "../random.ts";
import { CANON } from "./canon.ts";
import type { WordPool } from "./pool.ts";

export const DEFAULT_WORDS_BITS = 70;
export const DEFAULT_WORDS_SEPARATOR = "-";
const MAX_WORDS = 64;

export interface WordsOptions extends ExtrasOptions {
  /** Exact number of words. Overrides `bits`. */
  readonly words?: number | undefined;
  /** Use as few words as reach this strength, counting the extras. Default 70. */
  readonly bits?: number | undefined;
  /** Goes between words. Without one (""), every word is capitalized. Default "-". */
  readonly separator?: string | undefined;
  /** The words to pick from. Default: the canon list. */
  readonly pool?: WordPool | undefined;
  /** Allow results below the 20-bit floor. */
  readonly force?: boolean | undefined;
}

/**
 * Checked settings, their exact strength, and the generator that goes with them.
 * Keeping the three together means a number can't be shown for other settings.
 */
export interface WordsRecipe {
  readonly words: number;
  readonly strength: Strength;
  /** True only when `force` allowed something too weak; warn about it. */
  readonly belowFloor: boolean;
  /** Makes one passphrase. Pass `globalThis.crypto`. */
  generate(random: RandomSource): string;
}

/**
 * Words mode: independent, uniform picks from a word pool, so words can repeat.
 *
 * @throws {SettingsError} if the settings don't make sense
 * @throws {RefusedError} if the result would be below the floor, without `force`
 */
export function planWords(options: WordsOptions = {}): WordsRecipe {
  const pool = options.pool ?? CANON;
  const extras = resolveExtras(options);
  const separator = checkSeparator(options.separator ?? DEFAULT_WORDS_SEPARATOR);
  if (separator === "" && extras.caps > 0) {
    throw new SettingsError(
      "Random capitals need a separator: without one, every word is capitalized anyway",
    );
  }

  const strengthOf = (count: number) => strengthFor(count, pool, extras);
  const words =
    options.words === undefined
      ? fewestWords(options.bits ?? DEFAULT_WORDS_BITS, extras.caps, strengthOf)
      : wholeNumber("Words", options.words, 1, MAX_WORDS);
  if (extras.caps > words) {
    throw new SettingsError(`Can't capitalize ${extras.caps} of ${plural(words, "word")}`);
  }

  const strength = strengthOf(words);
  const belowFloor = strength.bits < FLOOR_BITS;
  if (belowFloor && !options.force) {
    throw new RefusedError(
      `That's only ${wholeBits(strength.bits)} bits; the minimum is ${FLOOR_BITS}`,
      strength,
    );
  }

  return {
    words,
    strength,
    belowFloor,
    generate: (random) => {
      checkSource(random);
      const picks = Array.from({ length: words }, () => randomItem(pool.words, random));
      return assemble(picks, extras, separator, random);
    },
  };
}

function strengthFor(count: number, pool: WordPool, extras: Extras): Strength {
  return totalStrength([
    {
      kind: "words",
      label: picksLabel(count, "random word", pool.size),
      bits: pickBits(pool.size, count),
    },
    ...extrasParts(extras, count),
  ]);
}

function fewestWords(bits: number, caps: number, strengthOf: (count: number) => Strength): number {
  if (!Number.isFinite(bits) || bits <= 0) {
    throw new SettingsError("The target strength must be a number of bits above 0");
  }
  for (let count = Math.max(1, caps); count <= MAX_WORDS; count++) {
    if (strengthOf(count).bits >= bits) return count;
  }
  throw new SettingsError(`${bits} bits is out of reach, even with ${MAX_WORDS} words`);
}
