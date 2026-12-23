/** Builds the line pools: every distinct line of a given length, each with its credit. */
import { sentencesOf } from "./sentences.ts";
import type { Speech } from "./transcript.ts";

/** How many words a line can have. The same as in core, which this folder doesn't depend on. */
export const SHORTEST = 2;
export const LONGEST = 12;

export interface Line {
  readonly text: string;
  /** Who said it first, and in which episode. */
  readonly episode: Speech["episode"];
  readonly character: string;
  /** How often it's said in the whole show. */
  readonly times: number;
}

export interface LineRules {
  /** Everyday words. A line made only of these is generic. */
  readonly common: ReadonlySet<string>;
  /** Words and phrases that keep a line out altogether. */
  readonly offensive: readonly string[];
  readonly misspelled: readonly string[];
  /** Well-known quotes, which have a pool of their own. */
  readonly famous: readonly string[];
}

export interface LinePools {
  /** Lines by word count, sorted, so the same transcripts always give the same files. */
  readonly byLength: ReadonlyMap<number, readonly Line[]>;
  /** Sentences or lines left out, by reason. */
  readonly dropped: Readonly<Record<string, number>>;
}

const ENDINGS = ["s", "t", "m", "re", "ll", "ve", "d"];

/** Adds contractions, because lines have no apostrophes: "what" also covers "whats". */
export function withContractions(words: Iterable<string>): Set<string> {
  return new Set([...words].flatMap((word) => [word, ...ENDINGS.map((ending) => word + ending)]));
}

export function buildLinePools(speeches: Iterable<Speech>, rules: LineRules): LinePools {
  const found = new Map<number, Map<string, Line>>();
  const dropped = { length: 0, "cut off": 0, digits: 0, repeats: 0 };
  for (const { text: speech, episode, character } of speeches) {
    for (const { words, cutOff } of sentencesOf(speech)) {
      // Digits would look like the random ones that get added.
      if (words.length < SHORTEST || words.length > LONGEST) dropped.length++;
      else if (cutOff) dropped["cut off"]++;
      else if (words.some((word) => /[0-9]/.test(word))) dropped.digits++;
      else {
        const text = words.join(" ");
        const lines = found.get(words.length) ?? new Map<string, Line>();
        found.set(words.length, lines);
        const known = lines.get(text);
        if (known) dropped.repeats++;
        lines.set(text, {
          ...(known ?? { text, episode, character }),
          times: (known?.times ?? 0) + 1,
        });
      }
    }
  }

  const filters = lineFilters(rules);
  const filtered = Object.fromEntries(Object.keys(filters).map((reason) => [reason, 0]));
  const byLength = new Map<number, Line[]>();
  for (const [length, lines] of [...found].sort(([a], [b]) => a - b)) {
    const kept = [...lines.values()].filter(({ text }) => {
      const reason = Object.keys(filters).find((name) => filters[name]?.(text));
      if (reason !== undefined) filtered[reason] = (filtered[reason] ?? 0) + 1;
      return reason === undefined;
    });
    kept.sort((a, b) => (a.text < b.text ? -1 : 1));
    byLength.set(length, kept);
  }
  return { byLength, dropped: { ...dropped, ...filtered } };
}

/** Finds these words and phrases in a text, matching whole words only. */
export function phraseFinder(phrases: readonly string[]): (text: string) => Set<string> {
  // By first word, because trying every phrase on every line takes seconds.
  const byFirstWord = Map.groupBy(phrases, (phrase) => phrase.split(" ", 1)[0]);
  return (text) => {
    const isIn = (phrase: string) => ` ${text} `.includes(` ${phrase} `);
    return new Set(text.split(" ").flatMap((word) => byFirstWord.get(word)?.filter(isIn) ?? []));
  };
}

export function containsAny(phrases: readonly string[]): (text: string) => boolean {
  const find = phraseFinder(phrases);
  return (text) => find(text).size > 0;
}

/** Everything that's said in a line, from single words to all of it. */
function piecesOf(line: string): string[] {
  const words = line.split(" ");
  return words.flatMap((_, from) =>
    words.slice(from).map((_, more) => words.slice(from, from + more + 1).join(" ")),
  );
}

function lineFilters(rules: LineRules): Record<string, (text: string) => boolean> {
  const common = withContractions(rules.common);
  const hasFamous = containsAny(rules.famous);
  const famousPieces = new Set(rules.famous.flatMap(piecesOf));
  return {
    offensive: containsAny(rules.offensive),
    misspelled: containsAny(rules.misspelled),
    // Either way around: a longer line that contains the quote, or a piece of the quote.
    famous: (text) => hasFamous(text) || famousPieces.has(text),
    "hard to retype": (text) => isHardToRetype(text.split(" ")),
    generic: (text) => text.split(" ").every((word) => common.has(word)),
  };
}

/** Sounds with no agreed spelling: "uh", "uhm", "hmm", "heh", "argh". */
const SOUND =
  /^(u+h*m+|u+h+|e+r+|e+u*h+m*|a+h+|(h+m+)+|m+h*m+|o{2,}h*|u+g+h+|a+r+g+h+|p+f+t+|s+h+|b+r+|h+e+h+(e+h*)*)$/;
/** Odd spellings of sounds that do have a usual one: "oh", "huh", "yeah", "whoa", "aw". */
const ODD_SOUND =
  /^(oh{2,}|hu{2,}h+|huh{2,}|(hu){2,}h*|ye{2,}a+h+|yea{2,}h+|yeah{2,}|w+h*o+a+h+|w+h+o{2,}a+|a+w{2,}h*|a{2,}w+h*)$/;
/** Pieces of a word that lost the rest: "s a nice lamp", "wh whats that". */
const FRAGMENT = /^(m|s|ll|re|ve|wh)$/;
/** Little words that people stumble over: "I, I returned that book." */
const STUMBLES = new Set(
  `i a an the and or but to of in on he she it we you they im its is are was my your his that
   this so if with for`.split(/\s+/),
);

/** You retype a passphrase from memory, so it can't depend on how a noise was spelled. */
export function isHardToRetype(words: readonly string[]): boolean {
  return words.some((word, i) => {
    if (/(.)\1\1/.test(word)) return true;
    if (SOUND.test(word) || ODD_SOUND.test(word) || FRAGMENT.test(word)) return true;
    const before = words[i - 1];
    if (before === undefined) return false;
    if (before === word) return STUMBLES.has(word) || word.length === 1;
    // "w what do you mean"
    return before.length === 1 && !"aio".includes(before) && word.startsWith(before);
  });
}
