/**
 * Estimates how strong an existing password is. Nobody can measure that without knowing
 * how it was made, so this errs on the low side: it looks at the password in several ways
 * and goes by the one that makes it weakest (PLAN.md §5).
 */

import { CANON, CHARACTER_WORDS, SCRIPT, type WordPool, waysToRead } from "@passtivus/core";
import { type MatchExtended, ZxcvbnFactory } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as english from "@zxcvbn-ts/language-en";
import { type KnownLines, LineFinder } from "./lines.ts";
import { isWord, readsLikeSentence, runsOf, wordsOf } from "./words.ts";

export type GrievanceKind =
  | "famous-line"
  | "line"
  | "common"
  | "sentence"
  | "one-word"
  | "short"
  | "repeats"
  | "sequence"
  | "keyboard"
  | "date";

export interface Grievance {
  readonly kind: GrievanceKind;
  /** Never quotes the password: it was typed where nobody could see it. */
  readonly text: string;
}

export interface Estimate {
  readonly bits: number;
  /** What's wrong with it, worst first. */
  readonly grievances: readonly Grievance[];
  /**
   * What it's worth if every character was picked at random, for a password that looks
   * like it. Nothing can tell for sure, so `bits` doesn't assume it.
   */
  readonly bitsIfRandom?: number;
}

const GRIEVANCES: Record<GrievanceKind, string> = {
  "famous-line": "It has a famous line from the show in it, and attackers have lists of those.",
  line: "It has a line from the show in it. Anyone who knows you're a fan can try them all.",
  common: "It's a common password, or close to one. Those are the first that attackers try.",
  sentence: "It reads like a sentence. Attackers have lists of quotes, titles and lyrics.",
  "one-word": "It's one word with little added, and attackers try every word there is.",
  short: "It's short. Use 12 characters or more.",
  repeats: "It repeats itself, which adds next to nothing.",
  sequence: 'It has a sequence in it, like "abc" or "123".',
  keyboard: "It follows the keys on the keyboard.",
  date: "It has a date in it, and there aren't many of those.",
};

/** What people said, rather than what a generator picked. */
const QUOTES: ReadonlySet<GrievanceKind> = new Set(["famous-line", "line", "sentence"]);

/** Longer than any password, short enough to stay quick. */
const MAX_LENGTH = 256;
const SHORT = 12;

/** What zxcvbn takes a character to be worth if nothing else explains it. */
const CHARACTER_BITS = Math.log2(10);
/** A word from a diceware list, the most that a single random word is usually worth. */
const WORD_BITS = Math.log2(7776);
/**
 * A sentence might be a quote, and there's no telling. Public cracking lists have over 20
 * million phrases, so that's what it's worth, for every ten words or so.
 */
const SENTENCE_BITS = Math.log2(20_000_000);
const SENTENCE_WORDS = 10;

const zxcvbn = new ZxcvbnFactory({
  graphs: common.adjacencyGraphs,
  maxLength: MAX_LENGTH,
  // Ranked, so the canon words go first. zxcvbn has never heard of Festivus.
  dictionary: {
    ...common.dictionary,
    ...english.dictionary,
    show: [...CANON.words, ...SCRIPT.words],
  },
});
const canon = new Set(CANON.words);
const script = new Set(SCRIPT.words);
/**
 * What it costs, at worst, that nothing shows where one word ends and the next begins, if
 * every word is from this list or the canon one.
 */
const glueBits = (words: readonly string[]) =>
  Math.log2(waysToRead(new Set([...CANON.words, ...words]), 2));
/** The same for the script words, and so for the characters' lists, which are parts of that. */
const GLUE_BITS = glueBits(SCRIPT.words);

/** A word list that all of the words in a password might come from. */
interface List {
  readonly words: ReadonlySet<string>;
  readonly bits: number;
  /** Letters in the longest word, here or on the canon list. */
  readonly longest: number;
  readonly glueBits: number;
  /** How many words it takes to tell that they're from this list. */
  readonly fewest: number;
}
const listOf = ({ words, size }: WordPool): Omit<List, "glueBits" | "fewest"> => ({
  words: new Set(words),
  bits: Math.log2(size),
  longest: [...CANON.words, ...words].reduce((longest, word) => Math.max(longest, word.length), 0),
});
/** A single word could be on any of these, so that proves nothing. */
const LISTS = [SCRIPT, ...CHARACTER_WORDS.values()].map(
  (pool): List => ({ ...listOf(pool), glueBits: GLUE_BITS, fewest: 2 }),
);

/**
 * Without `known`, lines from the show are only taken for sentences. `own` is a word list
 * that the person brought along.
 */
export function createEstimator(
  known?: KnownLines,
  own?: WordPool,
): (password: string) => Estimate {
  const finder = known && new LineFinder(known);
  // Whoever brought a list along may well have picked a single word from it.
  const lists = own
    ? [...LISTS, { ...listOf(own), glueBits: glueBits(own.words), fewest: 1 }]
    : LISTS;
  return (password) => {
    const text = password.slice(0, MAX_LENGTH);
    // "s0up" is "soup" to an attacker, so it is here too.
    const isList = hasSeparator(text);
    const readings = [...new Set([text, undisguise(text, "i"), undisguise(text, "l")])].map(
      (each) => read(each, finder, lists, isList && each !== text),
    );
    const weakest = readings.reduce((a, b) => (b.bits < a.bits ? b : a));
    const kinds = new Set(weakest.kinds);
    if (text.length < SHORT) kinds.add("short");
    if (kinds.has("common")) kinds.delete("one-word"); // says the same
    const random = weakest.looksRandom ? text.length * Math.log2(alphabetSize(text)) : 0;
    return {
      bits: weakest.bits,
      grievances: (Object.keys(GRIEVANCES) as GrievanceKind[])
        .filter((kind) => kinds.has(kind))
        .map((kind) => ({ kind, text: GRIEVANCES[kind] })),
      ...(random > weakest.bits ? { bitsIfRandom: random } : {}),
    };
  };
}

/** With `isList`, it can't be a sentence: any little words in it are separators, undisguised. */
function read(
  text: string,
  finder: LineFinder | undefined,
  lists: readonly List[],
  isList: boolean,
) {
  const { guessesLog10, sequence } = zxcvbn.check(text);
  const words = wordsOf(text);
  const runs = runsOf(text);
  const found = finder?.find(words, CHARACTER_BITS);
  const fromList = Math.min(...lists.map((list) => listBits(runs, list)));
  const areWords = found !== undefined || Number.isFinite(fromList) || words.every(isWord);
  const rest = restBits(text, areWords);
  const kinds = patternsIn(sequence, text);

  // What the letters are worth, going by the reading that makes them weakest. Whatever is
  // between and around them counts the same in every reading.
  let letters = Math.min(
    words.reduce((sum, word) => sum + wordBits(word), 0) - (words.length - runs.length) * GLUE_BITS,
    fromList,
  );
  const lower = (bits: number, kind: GrievanceKind) => {
    if (bits >= letters) return false;
    letters = bits;
    kinds.push(kind);
    return true;
  };
  const isLine = found && lower(found.bits, found.famous ? "famous-line" : "line");
  if (!isList && !(isLine && found.lettersLeft === 0) && readsLikeSentence(words)) {
    lower(SENTENCE_BITS * Math.ceil(words.length / SENTENCE_WORDS), "sentence");
  }
  const isQuote = kinds.some((kind) => QUOTES.has(kind));
  if (words.length === 1 && isWord(words[0] as string) && rest < WORD_BITS) kinds.push("one-word");

  const unexplained = sequence.filter((match) => match.pattern === "bruteforce");
  const random = unexplained.reduce((sum, match) => sum + match.token.length, 0);
  return {
    bits: Math.min(toBits(guessesLog10), letters + rest),
    kinds,
    // zxcvbn can't explain most lines and sentences, but that doesn't make them random.
    looksRandom: !isQuote && random >= text.length * 0.75,
  };
}

/** How many characters there are of the kinds that this has: a–z, A–Z, 0–9 and the rest. */
function alphabetSize(text: string): number {
  const kinds: [RegExp, number][] = [
    [/[a-z]/, 26],
    [/[A-Z]/, 26],
    [/[0-9]/, 10],
    [/[^a-zA-Z0-9]/, 33],
  ];
  return kinds.reduce((sum, [kind, size]) => sum + (kind.test(text) ? size : 0), 0);
}

/** What a word is worth as a random pick from the smallest list that has it. */
function wordBits(word: string): number {
  if (canon.has(word)) return Math.log2(CANON.size);
  if (script.has(word)) return Math.log2(SCRIPT.size);
  const spelledOut = word.length * CHARACTER_BITS;
  return isWord(word) ? Math.min(spelledOut, WORD_BITS) : spelledOut;
}

/**
 * What the letters are worth if every word is from this list, or from the canon one, as they
 * can be with --canon. If they can't be split into such words, the list proves nothing.
 */
function listBits(runs: readonly string[], list: List): number {
  let total = { bits: 0, words: 0 };
  for (const run of runs) {
    const best = [total];
    for (let end = 1; end <= run.length; end++) {
      let cheapest = { bits: Number.POSITIVE_INFINITY, words: 0 };
      for (let start = Math.max(0, end - list.longest); start < end; start++) {
        const before = best[start] as typeof cheapest;
        const word = run.slice(start, end);
        const bits =
          before.bits +
          Math.min(
            list.words.has(word) ? list.bits : Number.POSITIVE_INFINITY,
            canon.has(word) ? Math.log2(CANON.size) : Number.POSITIVE_INFINITY,
          ) -
          (start > 0 ? list.glueBits : 0);
        if (bits < cheapest.bits) cheapest = { bits, words: before.words + 1 };
      }
      best.push(cheapest);
    }
    total = best.at(-1) as typeof total;
  }
  return total.words < list.fewest ? Number.POSITIVE_INFINITY : total.bits;
}

/** What's left without the letters and whatever separates the words. */
function restBits(text: string, areWords: boolean): number {
  const pieces = piecesOf(text);
  const separator = separatorOf(pieces, areWords);
  const extras = pieces.map((piece, i) => {
    const [before, after] = sides(pieces, i);
    if (before && after && piece === separator) return "";
    const start = before && piece.startsWith(separator) ? separator.length : 0;
    const end = after && piece.endsWith(separator) ? separator.length : 0;
    return piece.slice(start, piece.length - end);
  });
  const rest = extras.join("");
  if (rest === "") return 0;
  // zxcvbn adds one or two to its counts, which makes a single digit worth 1 in 12.
  return Math.min(toBits(zxcvbn.check(rest).guessesLog10), rest.length * CHARACTER_BITS);
}

/** Whatever is around the letters: before the first, between them, and after the last. */
function piecesOf(text: string): string[] {
  return text
    .replace(/['’]/g, "")
    .split(/\p{L}+/u)
    .map((piece) => piece.replace(/\s/g, ""));
}

/** Whether there are letters before a piece, and after it. */
function sides(pieces: readonly string[], i: number): [before: boolean, after: boolean] {
  return [i > 0, i < pieces.length - 1];
}

/**
 * What separates the words: whatever most of the pieces around them have in common. Between
 * two words that's either only the separator, or some extras with one on each side. Seen
 * once it proves nothing, except between two words. If there's none, it's an empty string.
 */
function separatorOf(pieces: readonly string[], areWords: boolean): string {
  const gaps = pieces.slice(1, -1);
  let best = { separator: "", count: 0 };
  for (const gap of new Set(gaps)) {
    for (let length = 1; length <= gap.length; length++) {
      const separator = gap.slice(0, length);
      const count = pieces.filter((_, i) => isSeparated(pieces, i, separator)).length;
      // The longest, if there are several: wherever "--" fits, "-" does too.
      if (count > best.count || (count === best.count && length > best.separator.length)) {
        best = { separator, count };
      }
    }
  }
  if (best.count >= 2 || (gaps.length === 1 && areWords)) return best.separator;
  if (gaps.length > 0 || !areWords) return "";
  // A single word: a symbol right next to it, if there's more behind that.
  const [before = "", after = ""] = pieces;
  return (/^[^\p{N}](?=.)/u.exec(after) ?? /(?<=.)[^\p{N}]$/u.exec(before))?.[0] ?? "";
}

/** True of "soup!pez!marble": words with a separator, which isn't an "i" in disguise. */
function hasSeparator(text: string): boolean {
  const pieces = piecesOf(text);
  const separator = separatorOf(pieces, false);
  const isEverywhere = pieces.slice(1, -1).every((_, i) => isSeparated(pieces, i + 1, separator));
  return separator !== "" && isEverywhere && wordsOf(text).every(isWord);
}

function isSeparated(pieces: readonly string[], i: number, separator: string): boolean {
  const piece = pieces[i] as string;
  const [before, after] = sides(pieces, i);
  if (before && after && piece === separator) return true;
  return (
    piece.length > separator.length * (before && after ? 2 : 1) &&
    (!before || piece.startsWith(separator)) &&
    (!after || piece.endsWith(separator))
  );
}

function toBits(guessesLog10: number): number {
  return guessesLog10 * Math.log2(10);
}

function patternsIn(sequence: readonly MatchExtended[], text: string): GrievanceKind[] {
  return sequence.flatMap((match): GrievanceKind[] => {
    // Not worth a mention if it's a small part, as "123" is after a whole line.
    if (match.token.length < Math.max(3, text.length / 4)) return [];
    const most = match.token.length >= text.length / 2;
    switch (match.pattern) {
      case "dictionary":
        return most && match.dictionaryName === "passwords-common" ? ["common"] : [];
      case "repeat":
        return ["repeats"];
      case "sequence":
        return ["sequence"];
      case "spatial":
        return ["keyboard"];
      case "date":
        return ["date"];
      default:
        return [];
    }
  });
}

const DISGUISES: Readonly<Record<string, string>> = {
  "0": "o",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "9": "g",
  "@": "a",
  $: "s",
  "!": "i",
  "+": "t",
};

/**
 * Undoes the usual swaps, such as 0 for o, wherever they look like part of a word, or like
 * "a" or "i" on its own. A "1" can stand for two letters, so say which.
 */
function undisguise(text: string, one: "i" | "l"): string {
  return text
    .replace(/(?<=^|\s)[4@](?=\s|$)/g, "a")
    .replace(/(?<=^|\s)[1!](?=\s|$)/g, "i")
    .replace(
      /(?<=\p{L})[01345789@$!+]+(?=\p{L}|\s|$)|(?<=^|\s)[01345789@$!+]+(?=\p{L})/gu,
      (chars) => [...chars].map((char) => (char === "1" ? one : DISGUISES[char])).join(""),
    );
}
