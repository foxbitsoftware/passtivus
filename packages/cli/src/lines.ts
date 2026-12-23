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

const PROBLEMS = {
  missing: "the lines from the show aren't here yet",
  outdated: "this version needs a newer set of the lines from the show",
  damaged: "the lines from the show are damaged",
  unreadable: "the lines from the show can't be read",
} as const;

/** The lines aren't part of Passtivus. Everyone gets them once, with library-card. */
export class NoLinesError extends Error {
  override readonly name = "NoLinesError";
  /** What's wrong, without a period. */
  readonly problem: string;
  readonly advice = "To get them: passtivus library-card";

  constructor(problem: keyof typeof PROBLEMS = "missing", details?: string) {
    super();
    this.problem = PROBLEMS[problem] + (details === undefined ? "" : ` (${details})`);
    this.message = [
      `${this.problem}.`,
      this.advice,
      "Random words don't need them: passtivus big-salad",
    ].join("\n");
  }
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
  const lines = loadLines(famous ? ["famous"] : lengthsFor(options), host);
  const noun = famous ? "famous line" : "line";
  if (character === undefined) return { pool: new LinePool(noun, lines) };

  const { characters } = host.shelf.read("credits") as CreditsFile;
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

/** The lengths to pick from, as the names of their files. */
function lengthsFor({ character, length }: Options): string[] {
  const usual = character === undefined ? String(DEFAULT_LINE_WORDS) : CHARACTER_LENGTH;
  return lengthsFrom(length ?? usual);
}

/** More lines than there are in the show. */
export const MORE_THAN_ALL = 2 ** 15;

/**
 * Made-up lines to try settings with while the real ones aren't here. Never make a passphrase
 * from them. What fails with these fails with the real ones too: there are more of them, and
 * they're as long as the real ones could be.
 */
export function standIns(options: Options): LinePool {
  const { character, famous } = options;
  const lengths = lengthsFor(options);
  // Every length has lines, but not from everybody. Nor is there a famous one of every length.
  const words = famous
    ? MAX_LINE_WORDS
    : Number(character === undefined ? lengths[0] : lengths.at(-1));
  const credit = { speaker: "Nobody", episode: "S99E01", title: "The Wetsuit" };
  const spell = (n: number) => n.toString(2).replaceAll("0", "o").replaceAll("1", "i");
  const rest = " so".repeat(words - 1);
  return new LinePool(
    "made-up line",
    Array.from({ length: MORE_THAN_ALL }, (_, i) => ({ text: spell(i) + rest, credit })),
  );
}

/** Loads every line there is, for `check`, or says why it can't. */
export function loadKnownLines(host: Host): KnownLines | NoLinesError {
  try {
    const pools = [];
    for (let length = MIN_LINE_WORDS; length <= MAX_LINE_WORDS; length++) {
      pools.push(new LinePool("line", loadLines([String(length)], host)));
    }
    return { famous: new LinePool("famous line", loadLines(["famous"], host)), pools };
  } catch (error) {
    if (error instanceof NoLinesError) return error;
    throw error;
  }
}

export function loadLines(names: readonly string[], host: Host): Line[] {
  const credits = host.shelf.read("credits") as CreditsFile;
  return names.flatMap((name) => readLines(host.shelf.read(name) as LineFile, credits));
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
