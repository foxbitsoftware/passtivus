/** From transcripts to the files that phrases are picked from. Pure: text in, text out. */
import type { LineConfig } from "./config.ts";
import { resolveFamous } from "./famous.ts";
import { buildLinePools, type Line } from "./line-pools.ts";
import { sha256 } from "./source.ts";
import { readTranscript, type Speech, type Transcript } from "./transcript.ts";

export interface Transcripts {
  readonly scripts: string;
  readonly episodes: string;
}

/** How large a file's pool is, and its hash: enough to tell that a build gave the same result. */
export interface Entry {
  readonly size: number;
  readonly sha256: string;
}

export interface LineFiles {
  /** File contents by name: "2" to "12", "famous" and "credits". */
  readonly files: ReadonlyMap<string, string>;
  readonly entries: Readonly<Record<string, Entry>>;
  /** Sentences and lines that were left out, by reason. */
  readonly dropped: Readonly<Record<string, number>>;
}

export function readSpeeches({ scripts, episodes }: Transcripts, config: LineConfig): Transcript {
  return readTranscript(scripts, episodes, { split: config.split, renames: config.speakers });
}

/** `source` says where the transcripts came from, and is recorded with the credits. */
export function buildLineFiles(
  speeches: readonly Speech[],
  config: LineConfig,
  source: string,
): LineFiles {
  const banned = [...config.keptOut, ...config.misspelled];
  const famous = resolveFamous(config.famous, speeches, banned);
  const { byLength, dropped } = buildLinePools(speeches, {
    common: new Set(config.common),
    offensive: config.keptOut,
    misspelled: config.misspelled,
    famous: famous.map((line) => line.text),
  });

  const files = new Map<string, string>();
  const entries: Record<string, Entry> = {};
  const add = (name: string, content: string, size: number) => {
    files.set(name, content);
    entries[name] = { size, sha256: sha256(content) };
  };
  const credits = new Credits();
  for (const [length, lines] of byLength) {
    add(String(length), credits.encode(lines), lines.length);
  }
  add("famous", credits.encode(famous), famous.length);
  add("credits", credits.tables(source), credits.size);
  return { files, entries, dropped };
}

/** Lines store numbers into two shared tables, so names and titles aren't repeated. */
class Credits {
  readonly #episodes = new Map<string, { index: number; title: string }>();
  readonly #characters = new Map<string, number>();

  get size(): number {
    return this.#episodes.size + this.#characters.size;
  }

  /** One `[text, episode, character, times]` entry per line. */
  encode(lines: readonly Line[]): string {
    const entries = lines.map(({ text, episode, character, times }) => {
      const known = this.#episodes.get(episode.id);
      const e = known ?? { index: this.#episodes.size, title: episode.title };
      this.#episodes.set(episode.id, e);
      const c = this.#characters.get(character) ?? this.#characters.size;
      this.#characters.set(character, c);
      return JSON.stringify([text, e.index, c, times]);
    });
    return `[\n${entries.join(",\n")}\n]\n`;
  }

  tables(source: string): string {
    const episodes = [...this.#episodes].map(([id, { title }]) => [id, title]);
    return `${JSON.stringify({ source, episodes, characters: [...this.#characters.keys()] })}\n`;
  }
}
