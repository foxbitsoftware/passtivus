import type { Line } from "../src/phrase/pool.ts";

/** Lines for tests, with a credit each. None of them is from the show. */
export function madeUpLines(...texts: string[]): Line[] {
  return texts.map((text, i) => ({
    text,
    credit: { speaker: `Speaker ${i + 1}`, episode: `S99E0${i + 1}`, title: `Title ${i + 1}` },
  }));
}

export const FIVE_WORDS = [
  "my parrot only whistles opera",
  "someone alphabetized the garden gnomes",
  "that sandwich hired an agent",
  "nobody irons a wetsuit twice",
];

/**
 * Different lines that are quick to make: a number spelled in letters, then filler. For
 * tests that need as many as the real pools have.
 */
export function numberedLines(count: number, words: number): string[] {
  const spell = (n: number) => [...String(n)].map((digit) => "abcdefghij"[Number(digit)]).join("");
  return Array.from({ length: count }, (_, i) =>
    [spell(i), ...Array(words - 1).fill("zz")].join(" "),
  );
}
