/**
 * The library-card command: gets the lines from the show, once. They aren't part of Passtivus, so
 * everyone builds them on their own computer, from transcripts that fans have made.
 */
import { join } from "node:path";
import { hatch, SettingsError } from "@passtivus/core";
import { whileBusy } from "./busy.ts";
import type { Host } from "./host.ts";
import { type LineConfig, readLineConfig } from "./library/config.ts";
import { LibraryError } from "./library/download.ts";
import { EDITION, type Edition } from "./library/edition.ts";
import { buildLineFiles, readSpeeches, type Transcripts } from "./library/line-files.ts";
import { type SourceFile, sha256 } from "./library/source.ts";
import { done, page, withCommand } from "./look.ts";

/** Takes the transcripts from `folder` if there is one, and otherwise downloads them. */
export async function libraryCard(
  folder: string | undefined,
  tinsel: boolean,
  host: Host,
  edition: Edition = EDITION,
  config: LineConfig = readLineConfig(),
): Promise<void> {
  const next = [withCommand("For your first one: passtivus --interactive", host)];
  const where = [host.style("dim", `They're in ${host.shelf.path}`)];
  if (host.shelf.isComplete()) {
    const already = [`${done(tinsel, host)}You already have the lines from the show.`];
    host.stdout(page([already, next, where], host));
    return;
  }

  const transcripts =
    folder === undefined ? await fetchAll(edition, host) : readAll(folder, edition, host);
  host.shelf.save(build(transcripts, edition, config));

  const { famous, credits: _, ...byLength } = edition.lines;
  const lines = Object.values(byLength).reduce((sum, { size }) => sum + size, 0);
  const indent = tinsel ? "  " : "";
  host.stdout(
    page(
      [
        hatch({ type: "library-card" }, { tinsel }).map((line) => host.style("dim", line)),
        [
          `${done(tinsel, host)}Got ${count(lines)} lines from the show, and ${count(famous?.size ?? 0)} famous ones.`,
          `${indent}That's all it takes: from now on, phrases work offline.`,
        ],
        next,
        where,
      ],
      host,
    ),
  );
}

async function fetchAll({ source }: Edition, host: Host): Promise<Transcripts> {
  const { scripts, episodes } = source;
  const total = scripts.bytes + episodes.bytes;
  const says = "Getting the transcripts…";
  const stop = new AbortController();
  let bytes = 0;
  let percent = 0;
  return whileBusy(says, host, async (say) => {
    const get = async (file: SourceFile) => {
      const text = await host.download(file, {
        signal: stop.signal,
        tell: (more) => {
          bytes += more;
          const now = Math.floor((bytes / total) * 100);
          if (now <= percent) return; // a second try starts over, but this doesn't go back
          percent = now;
          say(`${says} ${now}%`);
        },
      });
      if (sha256(text) === file.sha256) return text;
      throw new LibraryError(
        `The ${file.name} that came isn't the one that Passtivus knows, so nothing was saved. ` +
          "Something on the way may have changed it",
      );
    };
    try {
      const [first, second] = await Promise.all([get(scripts), get(episodes)]);
      return { scripts: first, episodes: second };
    } catch (error) {
      // The other one would keep the command from ending.
      stop.abort();
      throw error;
    }
  });
}

function readAll(folder: string, { source }: Edition, host: Host): Transcripts {
  const read = (file: SourceFile) => {
    const path = join(folder, file.name);
    const text = host.readFile(path);
    if (sha256(text) === file.sha256) return text;
    throw new SettingsError(
      `"${path}" isn't the version that Passtivus knows. That one is at\n${source.page}`,
    );
  };
  return { scripts: read(source.scripts), episodes: read(source.episodes) };
}

function build(
  transcripts: Transcripts,
  { source, lines }: Edition,
  config: LineConfig,
): ReadonlyMap<string, string> {
  const { speeches } = readSpeeches(transcripts, config);
  const { files, entries } = buildLineFiles(speeches, config, source.id);
  const names = Object.keys({ ...lines, ...entries });
  const odd = names.filter((name) => lines[name]?.sha256 !== entries[name]?.sha256);
  if (odd.length === 0) return files;
  throw new LibraryError(
    `The lines came out different than they should (${odd.join(", ")}), so nothing was saved. ` +
      "That's a bug in Passtivus",
  );
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}
