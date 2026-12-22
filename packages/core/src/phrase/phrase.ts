import {
  FLOOR_BITS,
  overlapPart,
  pickBits,
  type Strength,
  type StrengthPart,
  totalStrength,
} from "../entropy.ts";
import {
  checkFloor,
  checkTarget,
  checkTogether,
  RefusedError,
  SettingsError,
  wholeNumber,
} from "../errors.ts";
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
   * `place` leave open. Default: the plain recipe, whatever its strength. A target that
   * is no higher than the floor and out of reach is refused, as the plain recipe would be.
   */
  readonly bits?: number | undefined;
  /** Goes between words. Without one (""), every word is capitalized. Default " ". */
  readonly separator?: string | undefined;
  /**
   * Allow results below the 20-bit floor, lines with nothing random added, and lowercase
   * words with no separator.
   */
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
  /** True only when `force` allowed words with nothing to tell them apart. */
  readonly together: boolean;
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
  const separator = checkSeparator(
    options.separator ?? DEFAULT_PHRASE_SEPARATOR,
    resolveExtras(options),
  );
  const together = runsTogether(separator, resolveExtras(options));
  const strengthOf = (shape: Shape) => strengthFor(shape, pool, together);
  const shape =
    options.bits === undefined ? plainShape(options) : reach(options.bits, options, strengthOf);
  const { lines, extras } = shape;
  const fewest = fewestWords(pool, lines);
  if (extras.caps > fewest) {
    throw new SettingsError(`Can't capitalize ${extras.caps} of ${plural(fewest, "word")}`);
  }

  const strength = strengthOf(shape);
  const bare = extras.digits + extras.symbols === 0;
  if (bare && !force) {
    throw new RefusedError(
      "A line with no random digit or symbol is a quote, not a password",
      strength,
      "bare",
    );
  }
  checkTogether(together, strength, force);

  return {
    lines,
    strength,
    belowFloor: checkFloor(strength, force),
    bare,
    together,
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
function reach(
  bits: number,
  options: PhraseOptions,
  strengthOf: (shape: Shape) => Strength,
): Shape {
  checkTarget(bits);
  for (const shape of shapes(options)) {
    // More lines may still have enough words to capitalize.
    if (shape.extras.caps > fewestWords(options.pool, shape.lines)) continue;
    if (strengthOf(shape).bits >= bits) return shape;
  }
  if (bits <= FLOOR_BITS) return plainShape(options);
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
function strengthFor({ lines, extras }: Shape, pool: LinePool, together: boolean): Strength {
  const picked: StrengthPart = {
    kind: "lines",
    label: picksLabel(lines, `random ${pool.noun}`, pool.size),
    bits: pickBits(pool.size, lines),
  };
  const allWays = together && waysToRead(withoutSpaces(pool), lines);
  const cases = [...waysToSplit(pool, lines)].map(([words, ways]) =>
    totalStrength([picked, overlapPart(allWays || ways, "lines"), ...extrasParts(extras, words)]),
  );
  return cases.reduce((weakest, next) => (next.bits < weakest.bits ? next : weakest));
}

function withoutSpaces(pool: LinePool): string[] {
  return pool.lines.map(({ text }) => text.replaceAll(" ", ""));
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
