import { readFileSync } from "node:fs";
import {
  type CreditsFile,
  DEFAULT_LINE_WORDS,
  type Line,
  type LineFile,
  LinePool,
  MAX_LINE_WORDS,
  MIN_LINE_WORDS,
  readLines,
  SettingsError,
} from "@passtivus/core";
import type { KnownLines } from "@passtivus/estimate";
import { characterKey, findCharacter } from "./characters.ts";
import type { Host } from "./host.ts";
import type { Options } from "./options.ts";

/** This copy was built without the show's lines, which aren't in the repository. */
export class NoLinesError extends Error {
  override readonly name = "NoLinesError";

  constructor() {
    super(
      "this copy was built without the lines from the show, so it can't make phrases. " +
        "The README says how to add them. Until then, use: passtivus big-salad",
    );
  }
}

/** Reads a line file from the installed core package. `Host.lineFile` for real. */
export function readLineFile(name: string): unknown {
  let text: string;
  try {
    text = readFileSync(new URL(import.meta.resolve(`@passtivus/core/lines/${name}.json`)), "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ERR_MODULE_NOT_FOUND") throw new NoLinesError();
    throw error;
  }
  return JSON.parse(text);
}

/** One person says far fewer lines than everybody, so --character takes more lengths. */
export const CHARACTER_LENGTH = "4-6";

export interface Lines {
  readonly pool: LinePool;
  /** Whose lines they are, if they're all one character's. */
  readonly character?: string;
}

/** Loads only the files that the options ask for. */
export function loadPool(options: Options, host: Host): Lines {
  const { character, famous, length } = options;
  if (famous && length !== undefined) {
    throw new SettingsError("--famous lines come as they are, so --length doesn't go with it");
  }
  const usual = character === undefined ? String(DEFAULT_LINE_WORDS) : CHARACTER_LENGTH;
  const lines = loadLines(famous ? ["famous"] : lengthsFrom(length ?? usual), host);
  const noun = famous ? "famous line" : "line";
  if (character === undefined) return { pool: new LinePool(noun, lines) };

  const { characters } = host.lineFile("credits") as CreditsFile;
  const name = findCharacter(character, characters, {
    problem: "There's no character called",
    advice: "To see who there is, use: passtivus bookman",
  });
  const said = lines.filter(({ credit }) => characterKey(credit.speaker) === characterKey(name));
  if (said.length === 0) {
    throw new SettingsError(
      famous
        ? `${name} has no famous lines`
        : `${name} has no lines of that length. Try --length ${MIN_LINE_WORDS}-${MAX_LINE_WORDS}`,
    );
  }
  return { pool: new LinePool(`${name} ${noun}`, said), character: name };
}

/** Loads every line there is, for `check`, or nothing if this copy has none. */
export function loadKnownLines(host: Host): KnownLines | undefined {
  try {
    const pools = [];
    for (let length = MIN_LINE_WORDS; length <= MAX_LINE_WORDS; length++) {
      pools.push(new LinePool("line", loadLines([String(length)], host)));
    }
    return { famous: new LinePool("famous line", loadLines(["famous"], host)), pools };
  } catch (error) {
    if (error instanceof NoLinesError) return undefined;
    throw error;
  }
}

export function loadLines(names: readonly string[], host: Host): Line[] {
  const credits = host.lineFile("credits") as CreditsFile;
  return names.flatMap((name) => readLines(host.lineFile(name) as LineFile, credits));
}

/** Reads "5" or "4-6", as the names of the files for those lengths. */
export function lengthsFrom(text: string): string[] {
  const [, first, last = first] = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(text) ?? [];
  const [shortest, longest] = [Number(first), Number(last)];
  // Written so that NaN fails too.
  if (!(MIN_LINE_WORDS <= shortest && shortest <= longest && longest <= MAX_LINE_WORDS)) {
    throw new SettingsError(
      `Length must be from ${MIN_LINE_WORDS} to ${MAX_LINE_WORDS} words, or a range such as 4-6`,
    );
  }
  return Array.from({ length: longest - shortest + 1 }, (_, i) => String(shortest + i));
}
