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
import type { Host } from "./host.ts";
import type { Options } from "./options.ts";

/** This copy was built without the show's lines, which aren't in the repository. */
export class NoLinesError extends Error {
  override readonly name = "NoLinesError";

  constructor() {
    super(
      "this copy was built without the lines from the show, so it can't make phrases. " +
        "The README says how to add them. Until then, use: passtivus words",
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

/** Loads only the files that the options ask for. */
export function loadPool(options: Options, host: Host): LinePool {
  if (options.famous) {
    if (options.length !== undefined) {
      throw new SettingsError("--famous lines come as they are, so --length doesn't go with it");
    }
    return new LinePool("famous line", loadLines(["famous"], host));
  }
  const [shortest, longest] = parseLength(options.length ?? String(DEFAULT_LINE_WORDS));
  const lengths = Array.from({ length: longest - shortest + 1 }, (_, i) => String(shortest + i));
  return new LinePool("line", loadLines(lengths, host));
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

function loadLines(names: readonly string[], host: Host): Line[] {
  const credits = host.lineFile("credits") as CreditsFile;
  return names.flatMap((name) => readLines(host.lineFile(name) as LineFile, credits));
}

/** Reads "5" or "4-6". */
function parseLength(text: string): [shortest: number, longest: number] {
  const [, first, last = first] = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(text) ?? [];
  const [shortest, longest] = [Number(first), Number(last)];
  // Written so that NaN fails too.
  if (!(MIN_LINE_WORDS <= shortest && shortest <= longest && longest <= MAX_LINE_WORDS)) {
    throw new SettingsError(
      `Length must be from ${MIN_LINE_WORDS} to ${MAX_LINE_WORDS} words, or a range such as 4-6`,
    );
  }
  return [shortest, longest];
}
