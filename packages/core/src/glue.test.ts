import { describe, expect, it } from "vitest";
import { seeded } from "../test/random-sources.ts";
import { waysToRead } from "./glue.ts";
import { randomIndex, randomItem } from "./random.ts";
import { SCRIPT } from "./words/script.ts";

/** The most ways to read any one result, found by trying every pick there is. */
function mostWays(texts: readonly string[], count: number): number {
  let ways = new Map([["", 1]]);
  for (let i = 0; i < count; i++) {
    const next = new Map<string, number>();
    for (const [start, n] of ways) {
      for (const text of texts) next.set(start + text, (next.get(start + text) ?? 0) + n);
    }
    ways = next;
  }
  return Math.max(...ways.values());
}

describe("waysToRead", () => {
  it.each<[string[], number, number]>([
    [["pen", "dant", "pendant"], 1, 1], // one word is only ever itself
    [["pen", "dant", "pendant"], 3, 4],
    [["soup", "pez", "marble"], 5, 1], // none starts or ends another
    [["art", "artist", "artistic"], 4, 1], // a chain, but only read forwards
    [["ab", "ab", "cd"], 2, 4], // the same letters twice, as two lines can have
  ])("allows for %j, %i in a row", (texts, count, ways) => {
    expect(waysToRead(texts, count)).toBe(ways);
  });

  it("never comes out below the real number", () => {
    const random = seeded(99);
    for (let round = 0; round < 300; round++) {
      // Two letters and short words, so that nearly everything starts something else.
      const word = () =>
        Array.from({ length: 1 + randomIndex(4, random) }, () => randomItem("ab", random)).join("");
      const texts = Array.from({ length: 2 + randomIndex(6, random) }, word);
      for (const count of [1, 2, 3, 4]) {
        expect(waysToRead(texts, count), `${texts}`).toBeGreaterThanOrEqual(mostWays(texts, count));
      }
    }
  });

  it("allows for three at every script word but the last", () => {
    expect(waysToRead(SCRIPT.words, 6)).toBe(3 ** 5);
  });
});
