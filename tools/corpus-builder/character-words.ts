/** Picks the words that each character favors, for `passtivus words --character`. */
import { wordsOf } from "../../packages/cli/src/library/sentences.ts";
import type { Speech } from "../../packages/cli/src/library/transcript.ts";

/** With fewer, each word would be worth less than 7.6 bits, and a passphrase would need many. */
export const FEWEST_CHARACTER_WORDS = 200;

/**
 * The script words that each character says more than their share of: whoever has 13% of the
 * dialogue favors a word if more than 13% of its uses are theirs. All the words a character
 * ever says would mostly be the ones that everybody does.
 *
 * Only for characters with enough of them. The one with the most comes first.
 */
export function pickCharacterWords(
  speeches: Iterable<Speech>,
  scriptWords: readonly string[],
  fewest: number = FEWEST_CHARACTER_WORDS,
): Map<string, string[]> {
  const script = new Set(scriptWords);
  const everyone = new Tally();
  const each = new Map<string, Tally>();
  for (const { text, character } of speeches) {
    const own = each.get(character) ?? new Tally();
    each.set(character, own);
    for (const word of wordsOf(text)) {
      if (!script.has(word)) continue;
      everyone.add(word);
      own.add(word);
    }
  }
  const favorites = [...each].map(([character, own]): [string, string[]] => {
    const share = own.total / everyone.total;
    const words = scriptWords.filter((word) => own.of(word) / everyone.of(word) > share);
    return [character, words];
  });
  return new Map(
    favorites
      .filter(([, words]) => words.length >= fewest)
      .sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1)),
  );
}

class Tally {
  readonly #times = new Map<string, number>();
  total = 0;

  add(word: string): void {
    this.#times.set(word, this.of(word) + 1);
    this.total++;
  }

  of(word: string): number {
    return this.#times.get(word) ?? 0;
  }
}
