/** Reads the hand-kept lists in config/. All the judgment calls live there, not in code. */
import { readFileSync } from "node:fs";
import { CANON } from "../../packages/core/src/words/canon.ts";
import { FEWEST_CHARACTER_WORDS } from "./character-words.ts";
import { type Pointer, parsePointers } from "./famous.ts";
import { SCRIPT_WORDS } from "./script-words.ts";
import type { EpisodeSplit } from "./transcript.ts";

export interface BuildConfig {
  readonly split?: EpisodeSplit | undefined;
  readonly speakers: ReadonlyMap<string, string>;
  /** The most common English words, most common first. */
  readonly common: readonly string[];
  /** Words and phrases that keep a line out, as well as the word itself. */
  readonly keptOut: readonly string[];
  readonly misspelled: readonly string[];
  /** Words that only the script wordlist leaves out. */
  readonly homophones: readonly string[];
  readonly notWords: readonly string[];
  readonly famous: readonly Pointer[];
  readonly canon: readonly string[];
  readonly scriptWords: number;
  /** How many favorite words a character needs to get a list. */
  readonly characterWords: number;
}

export function readConfig(): BuildConfig {
  return {
    // The source files the pilot and "The Stakeout" under one ID. Its own numbering starts
    // at "The Stakeout", so the pilot becomes episode 0.
    split: { id: "S01E01", firstId: "S01E00", secondStartsAt: 211 },
    speakers: parseRenames(readList("speakers")),
    common: parseWords(readList("common-words")),
    keptOut: parsePhrases(readList("kept-out")),
    misspelled: parseWords(readList("misspelled")),
    homophones: parseWords(readList("homophones")),
    notWords: parseWords(readList("not-words")),
    famous: parsePointers(readList("famous")),
    canon: CANON.words,
    scriptWords: SCRIPT_WORDS,
    characterWords: FEWEST_CHARACTER_WORDS,
  };
}

function readList(name: string): string {
  return readFileSync(new URL(`./config/${name}.txt`, import.meta.url), "utf8");
}

const withoutComments = (list: string) =>
  list.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("#"));

export function parseWords(list: string): string[] {
  return parseEntries(list, /^[a-z]+$/);
}

/** Like parseWords, but "hang_on" stands for the phrase "hang on". */
export function parsePhrases(list: string): string[] {
  return parseEntries(list, /^[a-z]+(?:_[a-z]+)*$/).map((entry) => entry.replaceAll("_", " "));
}

function parseEntries(list: string, shape: RegExp): string[] {
  const entries = withoutComments(list).join(" ").trim().split(/\s+/);
  const odd = entries.find((entry) => !shape.test(entry));
  if (odd !== undefined) throw new Error(`"${odd}" isn't a lowercase word`);
  return entries;
}

export function parseRenames(list: string): Map<string, string> {
  return new Map(
    withoutComments(list).map((line) => {
      const [from, to, ...more] = line.split(" = ");
      if (!from || !to || more.length > 0) throw new Error(`Not a "name = name" line: ${line}`);
      return [from, to];
    }),
  );
}
