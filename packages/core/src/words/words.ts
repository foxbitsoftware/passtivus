import { overlapPart, pickBits, type Strength, totalStrength } from "../entropy.ts";
import { checkFloor, checkTarget, checkTogether, SettingsError, wholeNumber } from "../errors.ts";
import {
  assemble,
  checkSeparator,
  type Extras,
  type ExtrasOptions,
  extrasParts,
  picksLabel,
  plural,
  resolveExtras,
  runsTogether,
} from "../extras.ts";
import { waysToRead } from "../glue.ts";
import { checkSource, type RandomSource, randomItem } from "../random.ts";
import { CANON } from "./canon.ts";
import type { WordPool } from "./pool.ts";
import { SCRIPT } from "./script.ts";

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
  /**
   * How many of the words come from the canon list instead, which has more of the show
   * in it but fewer words. They go first. Default 0.
   */
  readonly canon?: number | undefined;
  /** The words to pick from. Default: the script wordlist. */
  readonly pool?: WordPool | undefined;
  /** Never use the same word twice. It costs a little strength: there are fewer results. */
  readonly noRepeats?: boolean | undefined;
  /** Allow results below the 20-bit floor, and lowercase words with no separator. */
  readonly force?: boolean | undefined;
}

/**
 * Checked settings, their exact strength, and the generator that goes with them.
 * Keeping the three together means a number can't be shown for other settings.
 */
export interface WordsRecipe {
  readonly words: number;
  /** Guaranteed for every result: the strength of the ones that are easiest to guess. */
  readonly strength: Strength;
  /** True only when `force` allowed something too weak; warn about it. */
  readonly belowFloor: boolean;
  /** True only when `force` allowed words with nothing to tell them apart. */
  readonly together: boolean;
  /** Makes one passphrase. Pass `globalThis.crypto`. */
  generate(random: RandomSource): string;
}

/**
 * Words mode: uniform picks from a word pool. Words can repeat, unless `noRepeats` says no.
 *
 * @throws {SettingsError} if the settings don't make sense
 * @throws {RefusedError} if the result would be below the floor, without `force`
 */
export function planWords(options: WordsOptions = {}): WordsRecipe {
  const { pool = SCRIPT, noRepeats = false, force = false } = options;
  const canon = wholeNumber("Canon words", options.canon ?? 0, 0, MAX_WORDS);
  const extras = resolveExtras(options);
  const separator = checkSeparator(options.separator ?? DEFAULT_WORDS_SEPARATOR, extras);
  const together = runsTogether(separator, extras);

  const picks: Picks = { canon, pool, noRepeats, together };
  const strengthOf = (count: number) => strengthFor(count, picks, extras);
  const most = noRepeats ? Math.min(MAX_WORDS, canon + pool.size - taken(picks)) : MAX_WORDS;
  const least = Math.max(1, canon, extras.caps);
  const words =
    options.words === undefined
      ? fewestWords(options.bits ?? DEFAULT_WORDS_BITS, least, most, strengthOf)
      : wholeNumber("Words", options.words, 1, MAX_WORDS);
  if (canon > words) {
    throw new SettingsError(`Can't pick ${canon} canon words when there are only ${words} words`);
  }
  if (extras.caps > words) {
    throw new SettingsError(`Can't capitalize ${extras.caps} of ${plural(words, "word")}`);
  }

  if (words > most) {
    throw new SettingsError(`There are only ${most} different words, so ${words} can't all differ`);
  }

  const strength = strengthOf(words);
  checkTogether(together, strength, force);
  return {
    words,
    strength,
    belowFloor: checkFloor(strength, force),
    together,
    generate: (random) => {
      checkSource(random);
      const picked: string[] = [];
      for (let i = 0; i < words; i++) {
        // Each position always uses the same list. If the canon words could land anywhere,
        // a word that's on both lists would make some passphrases likelier than others.
        const list = i < canon ? CANON.words : pool.words;
        const left = noRepeats ? list.filter((word) => !picked.includes(word)) : list;
        picked.push(randomItem(left, random));
      }
      return assemble(picked, extras, separator, random);
    },
  };
}

/** Where the words come from. */
interface Picks {
  readonly canon: number;
  readonly pool: WordPool;
  readonly noRepeats: boolean;
  readonly together: boolean;
}

/**
 * How many words of the pool the canon words can use up, if none can repeat. The more do,
 * the fewer are left to pick from, so the strength allows for as many as possible.
 */
function taken({ canon, pool }: Picks): number {
  if (canon === 0) return 0;
  const words = new Set(pool.words);
  return Math.min(canon, CANON.words.filter((word) => words.has(word)).length);
}

function strengthFor(count: number, picks: Picks, extras: Extras): Strength {
  const { canon, pool, noRepeats, together } = picks;
  const part = (kind: "canon" | "words", picked: number, name: string, size: number) => {
    if (picked === 0) return undefined;
    const noun = `random ${name}word`;
    if (!noRepeats) {
      return { kind, label: picksLabel(picked, noun, size), bits: pickBits(size, picked) };
    }
    // The second word is one of the rest, the third one of what's left after that, and so on.
    const left = Array.from({ length: picked }, (_, i) => size - i);
    const from = `from ${size.toLocaleString("en-US")}, no repeats`;
    return {
      kind,
      label: `${plural(picked, noun)} ${from}`,
      bits: left.reduce((sum, choices) => sum + pickBits(choices), 0),
    };
  };
  const lists = [...(canon > 0 ? CANON.words : []), ...(count > canon ? pool.words : [])];
  return totalStrength([
    part("canon", canon, "canon ", CANON.size),
    part(
      "words",
      count - canon,
      pool === SCRIPT ? "" : `${pool.name} `,
      noRepeats ? pool.size - taken(picks) : pool.size,
    ),
    together ? overlapPart(waysToRead(new Set(lists), count), "words") : undefined,
    ...extrasParts(extras, count),
  ]);
}

function fewestWords(
  bits: number,
  least: number,
  most: number,
  strengthOf: (count: number) => Strength,
): number {
  checkTarget(bits);
  for (let count = least; count <= most; count++) {
    if (strengthOf(count).bits >= bits) return count;
  }
  throw new SettingsError(`${bits} bits is out of reach, even with ${plural(most, "word")}`);
}
