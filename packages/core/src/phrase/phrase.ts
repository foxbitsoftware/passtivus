import { pickBits, type Strength, type StrengthPart, totalStrength } from "../entropy.ts";
import { checkFloor, checkTarget, RefusedError, SettingsError, wholeNumber } from "../errors.ts";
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
import type { Credit, LinePool } from "./pool.ts";

export const DEFAULT_LINE_WORDS = 5;
export const DEFAULT_PHRASE_SEPARATOR = " ";
export const DEFAULT_PHRASE_EXTRAS = { digits: 2, symbols: 1 } as const;
const MAX_LINES = 8;

export interface PhraseOptions extends ExtrasOptions {
  /** The lines to pick from. Core doesn't come with any: see `readLines`. */
  readonly pool: LinePool;
  /** How many lines to chain. Default 1. */
  readonly lines?: number | undefined;
  /**
   * Reach at least this strength, by changing whatever `lines`, `digits`, `symbols` and
   * `place` leave open. Default: the plain recipe, whatever its strength.
   */
  readonly bits?: number | undefined;
  /** Goes between words. Without one (""), every word is capitalized. Default " ". */
  readonly separator?: string | undefined;
  /** Allow results below the 20-bit floor, and lines with nothing random added. */
  readonly force?: boolean | undefined;
}

export interface Phrase {
  readonly passphrase: string;
  /** One for each line, in order. */
  readonly credits: readonly Credit[];
}

/** Like `WordsRecipe`: checked settings, their strength, and the generator for them. */
export interface PhraseRecipe {
  readonly lines: number;
  /**
   * Guaranteed for every result. If the lines vary in length, some results are harder to
   * guess than others, and this is the strength of the easiest.
   */
  readonly strength: Strength;
  /** True only when `force` allowed something too weak; warn about it. */
  readonly belowFloor: boolean;
  /** True only when `force` allowed a line with no random digit or symbol; warn about it. */
  readonly bare: boolean;
  /** Makes one passphrase. Pass `globalThis.crypto`. */
  generate(random: RandomSource): Phrase;
}

/** What `bits` can change. */
interface Shape {
  readonly lines: number;
  readonly extras: Extras;
}

/**
 * Phrase mode: independent, uniform picks from a pool of real lines, word for word, plus
 * random digits and symbols.
 *
 * @throws {SettingsError} if the settings don't make sense
 * @throws {RefusedError} without `force`, if the result would be below the floor, or a
 *   line with no random digit or symbol: that's a quote, not a password
 */
export function planPhrase(options: PhraseOptions): PhraseRecipe {
  const { pool, force = false } = options;
  const shape = options.bits === undefined ? plainShape(options) : reach(options.bits, options);
  const { lines, extras } = shape;
  const separator = checkSeparator(options.separator ?? DEFAULT_PHRASE_SEPARATOR, extras);
  const fewest = fewestWords(pool, lines);
  if (extras.caps > fewest) {
    throw new SettingsError(`Can't capitalize ${extras.caps} of ${plural(fewest, "word")}`);
  }

  const strength = strengthFor(shape, pool);
  const bare = extras.digits + extras.symbols === 0;
  if (bare && !force) {
    throw new RefusedError(
      "A line with no random digit or symbol is a quote, not a password",
      strength,
      "bare",
    );
  }

  return {
    lines,
    strength,
    belowFloor: checkFloor(strength, force),
    bare,
    generate: (random) => {
      checkSource(random);
      const picks = Array.from({ length: lines }, () => randomItem(pool.lines, random));
      const words = picks.flatMap(({ text }) => text.split(" "));
      return {
        passphrase: assemble(words, extras, separator, random),
        credits: picks.map(({ credit }) => credit),
      };
    },
  };
}

function plainShape(options: PhraseOptions): Shape {
  return {
    lines: wholeNumber("Lines", options.lines ?? 1, 1, MAX_LINES),
    extras: resolveExtras(options, DEFAULT_PHRASE_EXTRAS),
  };
}

/** The first shape that is strong enough, going from easiest to remember to hardest. */
function reach(bits: number, options: PhraseOptions): Shape {
  checkTarget(bits);
  for (const shape of shapes(options)) {
    // More lines may still have enough words to capitalize.
    if (shape.extras.caps > fewestWords(options.pool, shape.lines)) continue;
    if (strengthFor(shape, options.pool).bits >= bits) return shape;
  }
  throw new SettingsError(`${bits} bits is out of reach with these settings`);
}

/** Random spots first, then more digits and symbols, then another line (PLAN.md §5). */
function* shapes(options: PhraseOptions): Generator<Shape> {
  const { lines: fewest, extras: plain } = plainShape(options);
  const extras = [plain];
  const add = (change: Partial<Extras>) => extras.push({ ...(extras.at(-1) ?? plain), ...change });
  if (options.place === undefined && plain.digits + plain.symbols > 0) add({ place: "random" });
  if (options.digits === undefined) add({ digits: plain.digits + 1 });
  if (options.symbols === undefined) add({ symbols: plain.symbols + 1 });
  if (options.digits === undefined) add({ digits: plain.digits + 2 });

  const most = options.lines === undefined ? MAX_LINES : fewest;
  for (let lines = fewest; lines <= most; lines++) {
    for (const each of extras) yield { lines, extras: each };
  }
}

/**
 * The strength of the results that are easiest to guess. Lines of different lengths leave
 * different numbers of places for extras, and can run together: "one two" + "three" reads
 * the same as "one" + "two three", so an attacker gets both with one guess.
 */
function strengthFor({ lines, extras }: Shape, pool: LinePool): Strength {
  const picked: StrengthPart = {
    kind: "lines",
    label: picksLabel(lines, `random ${pool.noun}`, pool.size),
    bits: pickBits(pool.size, lines),
  };
  const cases = [...waysToSplit(pool, lines)].map(([words, ways]) =>
    totalStrength([picked, overlapPart(ways), ...extrasParts(extras, words)]),
  );
  return cases.reduce((weakest, next) => (next.bits < weakest.bits ? next : weakest));
}

function overlapPart(ways: number): StrengthPart | undefined {
  if (ways === 1) return undefined;
  return {
    kind: "overlap",
    label: `up to ${ways} sets of lines can read the same`,
    bits: -Math.log2(ways),
  };
}

/**
 * For every number of words that `lines` lines can add up to: at most how many ways there
 * are to split that many words back into lines.
 */
function waysToSplit(pool: LinePool, lines: number): Map<number, number> {
  let ways = new Map([[0, 1]]);
  for (let line = 0; line < lines; line++) {
    const next = new Map<number, number>();
    for (const [words, count] of ways) {
      for (const length of pool.lengths) {
        next.set(words + length, (next.get(words + length) ?? 0) + count);
      }
    }
    ways = next;
  }
  return pool.endsAreClear ? new Map([...ways.keys()].map((words) => [words, 1])) : ways;
}

function fewestWords(pool: LinePool, lines: number): number {
  return (pool.lengths[0] as number) * lines;
}
