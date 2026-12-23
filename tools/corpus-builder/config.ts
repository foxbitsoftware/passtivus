/** Everything the build goes by: the lists that ship with the CLI, and the ones for word lists. */
import { readFileSync } from "node:fs";
import {
  type LineConfig,
  parseWords,
  readLineConfig,
} from "../../packages/cli/src/library/config.ts";
import { CANON } from "../../packages/core/src/words/canon.ts";
import { FEWEST_CHARACTER_WORDS } from "./character-words.ts";
import { SCRIPT_WORDS } from "./script-words.ts";

export interface BuildConfig extends LineConfig {
  /** Words that only the script wordlist leaves out. */
  readonly homophones: readonly string[];
  readonly notWords: readonly string[];
  readonly canon: readonly string[];
  readonly scriptWords: number;
  /** How many favorite words a character needs to get a list. */
  readonly characterWords: number;
}

export function readConfig(): BuildConfig {
  return {
    ...readLineConfig(),
    homophones: parseWords(readList("homophones")),
    notWords: parseWords(readList("not-words")),
    canon: CANON.words,
    scriptWords: SCRIPT_WORDS,
    characterWords: FEWEST_CHARACTER_WORDS,
  };
}

function readList(name: string): string {
  return readFileSync(new URL(`./config/${name}.txt`, import.meta.url), "utf8");
}
