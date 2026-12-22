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
