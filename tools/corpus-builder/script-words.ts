/** Picks the script wordlist: single words from the show, for words mode. */
import { isHardToRetype } from "../../packages/cli/src/library/line-pools.ts";
import { wordsOf } from "../../packages/cli/src/library/sentences.ts";
import type { Speech } from "../../packages/cli/src/library/transcript.ts";

/** Exactly this many, so each word is worth exactly 12 bits. */
export const SCRIPT_WORDS = 4096;
const WORD = /^[a-z]{3,9}$/;
/** A word with any apostrophe in it, or at the end of a clipped one ("goin'"). */
const TOKEN = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*(?:(?<=in)['’])?/gu;

export interface WordRules {
  /** Hand-picked words. The ones said on the show are always in, even if they're names. */
  readonly canon: Iterable<string>;
  /** Little words like "the" and "would". Other forms of them can still go in. */
  readonly common: Iterable<string>;
  /** Words that never go in, in any form: homophones, noises, typos, offensive words. */
  readonly excluded: Iterable<string>;
}

interface Usage {
  readonly episodes: Set<string>;
  times: number;
  lowercase: number;
  contraction: boolean;
}

/**
 * Words used in the most episodes come first. Only one form of each word gets in
 * ("pretzel" or "pretzels", never both), so there's no guessing which one it was.
 */
export function pickScriptWords(
  speeches: Iterable<Speech>,
  rules: WordRules,
  size: number = SCRIPT_WORDS,
): string[] {
  const said = countWords(speeches);
  const common = new Set(rules.common);
  const excluded = new Set([...rules.excluded].map(wordFamily));
  const ranked = [...said]
    .filter(
      ([word, usage]) =>
        !usage.contraction &&
        !isName(usage) &&
        !common.has(word) &&
        !excluded.has(wordFamily(word)) &&
        !isHardToRetype([word]),
    )
    .sort(([, x], [, y]) => y.episodes.size - x.episodes.size || y.times - x.times)
    .map(([word]) => word);
  const canon = [...rules.canon].filter((word) => said.has(word)).sort();

  const picked = new Map<string, string>();
  for (const word of [...canon, ...ranked]) {
    if (picked.size === size) break;
    if (!WORD.test(word)) continue;
    const family = wordFamily(word);
    if (!picked.has(family)) picked.set(family, word);
  }
  if (picked.size < size) throw new Error(`Only ${picked.size} of ${size} script words qualify`);
  return [...picked.values()].sort();
}

function countWords(speeches: Iterable<Speech>): Map<string, Usage> {
  const said = new Map<string, Usage>();
  for (const { text, episode } of speeches) {
    for (const token of text.match(TOKEN) ?? []) {
      const word = wordsOf(token)[0];
      if (word === undefined) continue;
      const usage = said.get(word) ?? {
        episodes: new Set(),
        times: 0,
        lowercase: 0,
        contraction: false,
      };
      said.set(word, usage);
      usage.episodes.add(episode.id);
      usage.times++;
      if (/^\p{Ll}/u.test(token)) usage.lowercase++;
      if (/['’]/.test(token)) usage.contraction = true;
    }
  }
  return said;
}

/** Names are capitalized nearly everywhere, other words only at the start of a sentence. */
function isName({ lowercase, times }: Usage): boolean {
  return lowercase / times <= 0.2;
}

const WORD_ENDINGS: readonly (readonly [ending: string, instead: string])[] = [
  ["iest", "y"],
  ["ie", "y"],
  ["ied", "y"],
  ["ier", "y"],
  ["ily", "y"],
  ["ing", ""],
  ["est", ""],
  ["ed", ""],
  ["er", ""],
  ["ly", ""],
];

/**
 * A rough stem that forms of one word share: walk, walks, walked and walking. It also
 * lumps some unrelated words together (hop and hope), which only costs a few words.
 */
export function wordFamily(word: string): string {
  // Only the last letter can be a plural, or "abused" would lose the s of "abuse".
  let stem = /[^s]s$/.test(word) && word.length > 3 ? word.slice(0, -1) : word;
  for (let shorter = withoutEnding(stem); shorter !== stem; shorter = withoutEnding(stem)) {
    stem = shorter;
  }
  return stem
    .replace(/(?<=..)e$/, "") // make → mak, like mak(ing)
    .replace(/([a-z])\1$/, "$1") // hopp(ing) → hop
    .replace(/(?<=.)us$/, "u") // serious(ly) → seriou, like the "plural" serious
    .replace(/y$/, "i");
}

function withoutEnding(word: string): string {
  if (/..eed$/.test(word)) return word.slice(0, -1); // agreed → agree
  if (/^[aeiou][a-z](?:ed|er|ing)$/.test(word)) return word.slice(0, 2); // used → us, like us(e)
  if (/^[a-z]ied$/.test(word)) return word.slice(0, -1); // lied → lie
  const match = WORD_ENDINGS.find(
    ([ending]) => word.endsWith(ending) && word.length - ending.length >= 3,
  );
  if (!match || word.endsWith("ss")) return word;
  return word.slice(0, -match[0].length) + match[1];
}
