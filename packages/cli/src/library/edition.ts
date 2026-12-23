/** The set of lines that this version of Passtivus works with: which transcripts, and what comes out. */
import { readFileSync } from "node:fs";
import type { Entry } from "./line-files.ts";
import { SOURCE, type Source, sha256 } from "./source.ts";

/** What `npm run corpus:build` made last. `words` are the word lists that core ships. */
export interface Lock {
  readonly source: string;
  readonly lines: Readonly<Record<string, Entry>>;
  readonly words: Readonly<Record<string, Entry>>;
}

export interface Edition {
  readonly source: Source;
  readonly lines: Readonly<Record<string, Entry>>;
  /** Changes with the transcripts and with the rules, so each edition gets a folder of its own. */
  readonly id: string;
}

/** `npm run build` copies it next to the compiled code. */
export function readLock(): Lock {
  return JSON.parse(readFileSync(new URL("./pools.lock.json", import.meta.url), "utf8")) as Lock;
}

export function makeEdition(source: Source, lines: Lock["lines"]): Edition {
  return { source, lines, id: sha256(JSON.stringify([source.id, lines])).slice(0, 8) };
}

export const EDITION: Edition = makeEdition(SOURCE, readLock().lines);
