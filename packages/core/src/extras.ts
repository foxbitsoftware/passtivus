/**
 * Random digits, symbols and capitals, shared by every mode, plus the assembly of
 * words and extras into one string.
 *
 * The strength shown is exact only if different picks always give different
 * strings. That holds because words are letters only, while digits, symbols and
 * separators never contain letters: the letters show where each word starts and
 * ends, and between two words there is either one separator, or a separator, some
 * extras and another separator. The exception is all lowercase without a separator, which
 * has a price: see glue.ts.
 */

import { combinations, pickBits, type StrengthPart } from "./entropy.ts";
import { SettingsError, wholeNumber } from "./errors.ts";
import { type RandomSource, randomItem, randomSubset } from "./random.ts";

export const DEFAULT_SYMBOLS = "!@#$%&*?-+";
const DIGITS = "0123456789";
const MAX_EXTRAS = 64;

/** Where digits and symbols go: together at the end, or anywhere between words. */
export type Place = "end" | "random";

export interface ExtrasOptions {
  /** How many random digits to add. */
  readonly digits?: number | undefined;
  /** How many random symbols to add. */
  readonly symbols?: number | undefined;
  /** Which symbols to pick from. */
  readonly symbolSet?: string | undefined;
  /** How many randomly chosen words to capitalize. */
  readonly caps?: number | undefined;
  readonly place?: Place | undefined;
  /** No capitals at all, not even where there's no separator. */
  readonly lowercase?: boolean | undefined;
}

export interface Extras {
  readonly digits: number;
  readonly symbols: number;
  readonly symbolSet: string;
  readonly caps: number;
  readonly place: Place;
  readonly lowercase: boolean;
}

/** Fills in defaults and checks every setting. */
export function resolveExtras(options: ExtrasOptions, defaults: Partial<Extras> = {}): Extras {
  const place = options.place ?? defaults.place ?? "end";
  if (place !== "end" && place !== "random") {
    throw new SettingsError(`Place must be "end" or "random"`);
  }
  const caps = wholeNumber("Capitals", options.caps ?? defaults.caps ?? 0, 0, MAX_EXTRAS);
  const lowercase = options.lowercase ?? defaults.lowercase ?? false;
  if (lowercase && caps > 0) {
    throw new SettingsError("Random capitals can't be all lowercase, so pick one");
  }
  return {
    digits: wholeNumber("Digits", options.digits ?? defaults.digits ?? 0, 0, MAX_EXTRAS),
    symbols: wholeNumber("Symbols", options.symbols ?? defaults.symbols ?? 0, 0, MAX_EXTRAS),
    symbolSet: checkSymbolSet(options.symbolSet ?? defaults.symbolSet ?? DEFAULT_SYMBOLS),
    caps,
    place,
    lowercase,
  };
}

function checkSymbolSet(set: string): string {
  if (!/^[!-/:-@[-`{-~]+$/.test(set)) {
    throw new SettingsError("The symbol set can only hold ASCII punctuation, such as !@#$%");
  }
  // A repeated symbol would be picked more often, and would inflate the count.
  if (new Set(set).size !== set.length) {
    throw new SettingsError("The symbol set has the same symbol more than once");
  }
  return set;
}

/** Checks that a separator can't be mistaken for part of a word, and fits the extras. */
export function checkSeparator(separator: string, { caps }: Extras): string {
  if (/[\p{L}\p{M}\p{C}]/u.test(separator)) {
    throw new SettingsError("The separator can't contain letters or control characters");
  }
  if (separator === "" && caps > 0) {
    throw new SettingsError(
      "Random capitals need a separator: without one, every word is capitalized anyway",
    );
  }
  return separator;
}

/** Whether nothing shows where one word ends and the next begins. */
export function runsTogether(separator: string, { lowercase }: Extras): boolean {
  return separator === "" && lowercase;
}

/** The strength each extra adds to a passphrase of `wordCount` words. */
export function extrasParts(extras: Extras, wordCount: number): (StrengthPart | undefined)[] {
  const { digits, symbols, symbolSet, caps, place } = extras;
  const total = digits + symbols;
  return [
    part("digits", digits, picksLabel(digits, "random digit", 10), pickBits(10, digits)),
    part(
      "symbols",
      symbols,
      picksLabel(symbols, "random symbol", symbolSet.length),
      pickBits(symbolSet.length, symbols),
    ),
    place === "random"
      ? part("spots", total, "random spots for them", Math.log2(layouts(extras, wordCount)))
      : undefined,
    part(
      "caps",
      caps,
      `${plural(caps, "random capital")} across ${plural(wordCount, "word")}`,
      Math.log2(combinations(wordCount, caps)),
    ),
  ];
}

/**
 * How many different layouts `place: "random"` can produce: the order of digits
 * and symbols, times the ways to spread them over the spots around the words.
 *
 * This is less than giving each extra its own spot, (words + 1)^extras. That
 * would count layouts that look the same, such as "4" then "9" landing in one
 * spot and "9" then "4" swapped into it, and so overstate the strength.
 */
function layouts({ digits, symbols }: Extras, wordCount: number): number {
  const total = digits + symbols;
  return combinations(total, digits) * combinations(total + wordCount, total);
}

/** Joins words and freshly picked extras. Every possible result is equally likely. */
export function assemble(
  words: readonly string[],
  extras: Extras,
  separator: string,
  random: RandomSource,
): string {
  // With no separator, capitals are what keeps "pen" + "dant" from being "pendant".
  const capitals = new Set(
    separator === "" && !extras.lowercase
      ? words.keys()
      : randomSubset(words.length, extras.caps, random),
  );

  // spots[i] holds the extras before word i; the last one, those after every word.
  const spots = new Array<string>(words.length + 1).fill("");
  const total = extras.digits + extras.symbols;
  const { digitAt, spotOf } =
    extras.place === "random"
      ? randomLayout(extras.digits, total, words.length, random)
      : { digitAt: (i: number) => i < extras.digits, spotOf: () => words.length };
  for (let i = 0; i < total; i++) {
    spots[spotOf(i)] += randomItem(digitAt(i) ? DIGITS : extras.symbolSet, random);
  }

  return spots
    .flatMap((extra, i) => {
      const word = words[i] ?? "";
      return [extra, capitals.has(i) ? capitalize(word) : word];
    })
    .filter((token) => token !== "")
    .join(separator);
}

/** Picks one of the `layouts()` uniformly. */
function randomLayout(digits: number, total: number, wordCount: number, random: RandomSource) {
  const digitSlots = new Set(randomSubset(total, digits, random));
  // Stars and bars: line up the extras and the words, and choose which places in
  // the line are extras. The i-th extra then has (its place − i) words before it.
  const places = randomSubset(total + wordCount, total, random);
  return {
    digitAt: (i: number) => digitSlots.has(i),
    spotOf: (i: number) => (places[i] as number) - i,
  };
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function part(kind: StrengthPart["kind"], count: number, label: string, bits: number) {
  return count === 0 ? undefined : { kind, label, bits };
}

/** Such as "2 random digits, each 1 of 10". */
export function picksLabel(count: number, noun: string, size: number): string {
  return `${plural(count, noun)}, ${count === 1 ? "" : "each "}1 of ${size.toLocaleString("en-US")}`;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
