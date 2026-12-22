/** Finds lines from the show in a password, however the words are joined or capitalized. */

import type { LinePool } from "@passtivus/core";

/**
 * Shorter lines turn up by accident, inside other words, so they only count when they are
 * all there is. No famous line is shorter.
 */
const FEWEST_LETTERS = 7;

export interface KnownLines {
  readonly famous: LinePool;
  /** The pools that phrases come from, one for each line length. */
  readonly pools: readonly LinePool[];
}

export interface FoundLines {
  /** What the letters are worth: each line as one pick from its pool, plus what's left. */
  readonly bits: number;
  readonly lines: number;
  readonly famous: boolean;
  /** Whether there's nothing but lines, so `bits` is the last word on these letters. */
  readonly nothingElse: boolean;
}

interface Entry {
  readonly bits: number;
  readonly famous: boolean;
}

export class LineFinder {
  readonly #byLetters = new Map<string, Entry>();
  #longest = 0;

  constructor({ famous, pools }: KnownLines) {
    for (const pool of [famous, ...pools]) {
      const entry = { bits: Math.log2(pool.size), famous: pool === famous };
      for (const { text } of pool.lines) {
        const letters = text.replaceAll(" ", "");
        // Two lines can have the same letters, split into different words.
        if ((this.#byLetters.get(letters)?.bits ?? Number.POSITIVE_INFINITY) < entry.bits) continue;
        this.#byLetters.set(letters, entry);
        this.#longest = Math.max(this.#longest, letters.length);
      }
    }
  }

  /** The cheapest way to make these letters out of lines and single letters. */
  find(letters: string, letterBits: number): FoundLines | undefined {
    const best: FoundLines[] = [{ bits: 0, lines: 0, famous: false, nothingElse: true }];
    for (let end = 1; end <= letters.length; end++) {
      const before = best[end - 1] as FoundLines;
      let cheapest: FoundLines = { ...before, bits: before.bits + letterBits, nothingElse: false };
      for (let start = Math.max(0, end - this.#longest); start < end; start++) {
        const all = start === 0 && end === letters.length;
        if (end - start < FEWEST_LETTERS && !all) break; // and so is every later start
        const line = this.#byLetters.get(letters.slice(start, end));
        const rest = best[start] as FoundLines;
        if (line === undefined || rest.bits + line.bits >= cheapest.bits) continue;
        cheapest = {
          bits: rest.bits + line.bits,
          lines: rest.lines + 1,
          famous: rest.famous || line.famous,
          nothingElse: rest.nothingElse,
        };
      }
      best.push(cheapest);
    }
    const found = best.at(-1) as FoundLines;
    return found.lines > 0 ? found : undefined;
  }
}
