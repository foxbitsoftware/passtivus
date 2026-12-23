/**
 * Builds the pools from the transcripts in corpus/.
 *
 *   npm run corpus:build               fails if the result isn't what the lock file expects
 *   npm run corpus:build -- --update   accepts a changed result, after changing the rules
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type Lock, readLock } from "../../packages/cli/src/library/edition.ts";
import { SOURCE } from "../../packages/cli/src/library/source.ts";
import { readConfig } from "./config.ts";
import { readSource } from "./download.ts";
import { type Built, buildPools, CHARACTER_WORDS_FILE, LINES_DIR } from "./pools.ts";

const root = new URL("../../", import.meta.url);
const inRepo = (path: string) => fileURLToPath(new URL(path, root));
const LOCK_FILE = "packages/cli/src/library/pools.lock.json";

function main(args: string[]): void {
  if (args.some((arg) => arg !== "--update")) throw new Error(`the only option is --update`);
  const read = (file: typeof SOURCE.scripts | typeof SOURCE.episodes) =>
    new TextDecoder("utf-8", { fatal: true }).decode(readSource(inRepo("corpus/"), file));
  const built = buildPools(
    { id: SOURCE.id, scripts: read(SOURCE.scripts), episodes: read(SOURCE.episodes) },
    readConfig(),
  );

  if (!args.includes("--update")) {
    const changed = differences(readLock(), built.lock);
    if (changed.length > 0) {
      throw new Error(
        `the result isn't what ${LOCK_FILE} expects:\n  ${changed.join("\n  ")}\n` +
          "Nothing was written. If you meant to change it, run: npm run corpus:build -- --update",
      );
    }
  }
  write(built);
  report(built);
}

function differences(expected: Lock, actual: Lock): string[] {
  const [old, now] = [entriesOf(expected), entriesOf(actual)];
  return [...new Set([...Object.keys(old), ...Object.keys(now)])].flatMap((path) => {
    const [before, after] = [old[path], now[path]];
    if (before?.sha256 === after?.sha256) return [];
    if (before?.size === after?.size) return [`${path}: same size, different contents`];
    return [`${path}: ${before?.size ?? "no"} entries expected, ${after?.size ?? "none"} built`];
  });
}

/** All that the lock records, by path. */
function entriesOf({ lines, words }: Lock): Lock["lines"] {
  const paths = Object.entries(lines).map(([name, entry]) => [`${LINES_DIR}${name}.json`, entry]);
  return { ...Object.fromEntries(paths), ...words };
}

function write({ files, lock }: Built): void {
  // Start clean, so a length that no longer exists doesn't leave its old file behind.
  rmSync(inRepo(LINES_DIR), { recursive: true, force: true });
  for (const [path, content] of [
    ...files,
    [LOCK_FILE, `${JSON.stringify(lock, null, 2)}\n`] as const,
  ]) {
    mkdirSync(dirname(inRepo(path)), { recursive: true });
    writeFileSync(inRepo(path), content);
  }
}

function report({ lock, leftOut }: Built): void {
  for (const [path, { size }] of Object.entries(entriesOf(lock))) {
    if (path.endsWith("credits.json")) continue;
    if (path === CHARACTER_WORDS_FILE) {
      console.log(`${path}: ${size} characters`);
      continue;
    }
    console.log(`${path}: ${size.toLocaleString("en-US")}, ${Math.log2(size).toFixed(2)} bits`);
  }
  const reasons = Object.entries(leftOut).map(([why, n]) => `${why} ${n.toLocaleString("en-US")}`);
  console.log(`Left out: ${reasons.join(" · ")}`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`corpus:build failed: ${(error as Error).message}`);
  process.exitCode = 1;
}
