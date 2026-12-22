/**
 * Estimates how strong an existing password is. Nobody can measure that without knowing
 * how it was made, so this errs on the low side: it looks at the password in several ways
 * and goes by the one that makes it weakest (PLAN.md §5).
 */

import { CANON, SCRIPT } from "@passtivus/core";
import { type MatchExtended, ZxcvbnFactory } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as english from "@zxcvbn-ts/language-en";
import { type KnownLines, LineFinder } from "./lines.ts";
import { isWord, readsLikeSentence, wordsOf } from "./words.ts";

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

/** Without `known`, lines from the show are only taken for sentences. */
export function createEstimator(known?: KnownLines): (password: string) => Estimate {
  const finder = known && new LineFinder(known);
  return (password) => {
    const text = password.slice(0, MAX_LENGTH);
    // "s0up" is "soup" to an attacker, so it is here too.
    const readings = [...new Set([text, undisguise(text)])].map((each) => read(each, finder));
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

function read(text: string, finder: LineFinder | undefined) {
  const { guessesLog10, sequence } = zxcvbn.check(text);
  const words = wordsOf(text);
  const rest = restBits(text);
  const kinds = patternsIn(sequence, text);

  // What the letters are worth, going by the reading that makes them weakest. Whatever is
  // between and around them counts the same in every reading.
  let letters = words.reduce((sum, word) => sum + wordBits(word), 0);
  const lower = (bits: number, kind: GrievanceKind) => {
    if (bits >= letters) return false;
    letters = bits;
    kinds.push(kind);
    return true;
  };
  const found = finder?.find(words, CHARACTER_BITS);
  const isLine = found && lower(found.bits, found.famous ? "famous-line" : "line");
  if (!(isLine && found.lettersLeft === 0) && readsLikeSentence(words)) {
    lower(SENTENCE_BITS * Math.ceil(words.length / SENTENCE_WORDS), "sentence");
  }
  if (words.length === 1 && isWord(words[0] as string) && rest < WORD_BITS) kinds.push("one-word");

  const unexplained = sequence.filter((match) => match.pattern === "bruteforce");
  const random = unexplained.reduce((sum, match) => sum + match.token.length, 0);
  return {
    bits: Math.min(toBits(guessesLog10), letters + rest),
    kinds,
    looksRandom: random >= text.length * 0.75,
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

/** What's left without the letters and whatever separates the words. */
function restBits(text: string): number {
  const rest = text.replace(/[\p{L}\s'’]/gu, "");
  const separator = separatorOf(text);
  const extras = separator === undefined ? rest : rest.replaceAll(separator, "");
  return extras === "" ? 0 : toBits(zxcvbn.check(extras).guessesLog10);
}

/** The symbol there's most of between the first letter and the last, if it's there twice. */
function separatorOf(text: string): string | undefined {
  const [inside = ""] = /\p{L}.*\p{L}/su.exec(text) ?? [];
  const counts = new Map<string, number>();
  for (const symbol of inside.match(/[^\p{L}\p{N}\s'’]/gu) ?? []) {
    counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
  }
  const [[symbol, count] = ["", 0]] = [...counts].sort(([, a], [, b]) => b - a);
  return count >= 2 ? symbol : undefined;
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
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

/** Undoes the usual swaps, such as 0 for o, wherever they look like part of a word. */
function undisguise(text: string): string {
  return text.replace(
    /(?<=\p{L})[013457@$]+(?=\p{L}|\s|$)|(?<=^|\s)[013457@$]+(?=\p{L})/gu,
    (chars) => [...chars].map((char) => DISGUISES[char]).join(""),
  );
}
