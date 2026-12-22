/** Finds the words in a password, whether or not there's anything between them. */

import { CANON, SCRIPT } from "@passtivus/core";
import { dictionary } from "@zxcvbn-ts/language-en";

const LONGEST_WORD = 20;
/** Words like "the" and "you", which sentences can't do without and word lists leave out. */
const LITTLE_WORDS = 200;
/** Nearly every pair of letters is a rare "word" in the list: initials, foreign words, typos. */
const SHORT_WORD_RANK = 1500;

/**
 * How common each word is, most common first: English, then what only the show says. The
 * English list has no one-letter words, and splits "don't" into "don" and "'t".
 */
const RANKS = new Map<string, number>([
  ["i", 0],
  ["a", 1],
]);
const add = (word: string) => RANKS.has(word) || RANKS.set(word, RANKS.size);
for (const word of dictionary["commonWords-en"]) {
  if (/^[a-z]{2,}$/.test(word) && (word.length > 3 || RANKS.size < SHORT_WORD_RANK)) add(word);
}
// Short ones included: nobody else knows "pez", and one gap stops a whole run of words.
for (const word of [...CANON.words, ...SCRIPT.words]) add(word);

const script = new Set(SCRIPT.words);

export function isWord(word: string): boolean {
  return RANKS.has(word);
}

function isLittle(word: string): boolean {
  // "theyre" and "dont" count as well, for "they" and "don", but "shell" isn't "she'll".
  // The script wordlist has no little words, so whatever is on it can't be one.
  if (script.has(word)) return false;
  return [word, word.replace(/(s|t|m|re|ll|ve|d)$/, "")].some(
    (each) => (RANKS.get(each) ?? Number.POSITIVE_INFINITY) < LITTLE_WORDS,
  );
}

/** Splits at everything but letters, and at capitals ("TwoWords"). */
export function runsOf(password: string): string[] {
  const runs = password
    // Only the ones in "don't" and "they're": elsewhere, they show where a word ends.
    .replace(/(?<=\p{L})['’](?=(?:s|t|m|re|ll|ve|d)(?!\p{L}))/giu, "")
    // The last part is for scripts without capitals, such as Japanese.
    .match(/\p{Lu}?\p{Ll}+|\p{Lu}+(?!\p{Ll})|[^\P{L}\p{Lu}\p{Ll}]+/gu);
  return (runs ?? []).map((run) => run.toLowerCase());
}

/** The same, and inside "twowords" as well. */
export function wordsOf(password: string): string[] {
  return runsOf(password).flatMap((run) =>
    isWord(run) || isLittle(run) ? run : (split(run) ?? run),
  );
}

/** At least four different words, a third of them little, and hardly any that aren't words. */
export function readsLikeSentence(words: readonly string[]): boolean {
  const little = words.filter(isLittle).length;
  const known = words.filter((word) => isWord(word) || isLittle(word)).length;
  return new Set(words).size >= 4 && little >= words.length / 3 && known >= words.length * 0.75;
}

/** The likeliest way to split letters into words, if there is one. */
function split(letters: string): string[] | undefined {
  // best[i]: the likeliest split of the first i letters. Rare words cost more, and so does
  // every extra word, or "together" would come out as "to get her".
  const best: ({ cost: number; words: string[] } | undefined)[] = [{ cost: 0, words: [] }];
  for (let end = 1; end <= letters.length; end++) {
    for (let start = Math.max(0, end - LONGEST_WORD); start < end; start++) {
      const before = best[start];
      const word = letters.slice(start, end);
      const rank = RANKS.get(word);
      if (before === undefined || rank === undefined) continue;
      const cost = before.cost + Math.log2(rank + 2) + 4;
      if (cost < (best[end]?.cost ?? Number.POSITIVE_INFINITY)) {
        best[end] = { cost, words: [...before.words, word] };
      }
    }
  }
  return best[letters.length]?.words;
}
