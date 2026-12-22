import { describe, expect, it } from "vitest";
import { CANON } from "./canon.ts";

/** Levenshtein distance: how many single-letter typos apart two words are. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(swap, (row[j] as number) + 1, (next[j - 1] as number) + 1));
    }
    row = next;
  }
  return row[b.length] as number;
}

describe("canon words", () => {
  it("has exactly 512 words, for 9 bits each", () => {
    expect(CANON.size).toBe(512);
    expect(Math.log2(CANON.size)).toBe(9);
  });

  it("uses 3 to 12 lowercase letters", () => {
    expect(CANON.words.filter((word) => !/^[a-z]{3,12}$/.test(word))).toEqual([]);
  });

  it("keeps every pair at least two typos apart, so no plurals or lookalikes", () => {
    const tooClose = CANON.words.flatMap((a, i) =>
      CANON.words.slice(i + 1).flatMap((b) => (distance(a, b) < 2 ? [`${a}/${b}`] : [])),
    );
    expect(tooClose).toEqual([]);
  });
});
