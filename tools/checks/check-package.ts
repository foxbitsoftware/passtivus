/**
 * Packs the packages, installs the tarballs into an empty folder the way a person
 * would, and runs the installed command. This catches what tests of the sources
 * can't: a file missing from the tarball, a broken bin entry, or test code that ships.
 *
 * Needs a build first: npm run build && npm run check:package
 */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_LINE_WORDS, MIN_LINE_WORDS } from "../../packages/core/src/index.ts";

const MIN_BITS = 70;
/** All a package may contain. npm adds the README and license if there are any. */
const ALLOWED =
  /^(dist\/(?!.*\.test\.).+\.(js|d\.ts)(\.map)?|dist\/lines\/(\d+|famous|credits)\.json|package\.json|README\.md|LICENSE)$/;

const root = fileURLToPath(new URL("../../", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "passtivus-package-"));
try {
  const version = check(scratch);
  console.log(`package: passtivus ${version} installs from its tarballs and runs.`);
} catch (error) {
  console.error(`package: the packed CLI doesn't work.\n${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

function check(folder: string): string {
  const packed = join(folder, "packed");
  const prefix = join(folder, "prefix");
  mkdirSync(packed);

  const report = JSON.parse(
    npm(["pack", "--workspaces", "--json", "--pack-destination", packed]),
  ) as Record<string, { name: string; files: { path: string }[] }>;
  for (const { name, files } of Object.values(report)) {
    assert(files.length > 1, `${name} is empty. Build first: npm run build`);
    for (const { path } of files) assert.match(path, ALLOWED, `${name} would ship ${path}`);
  }

  // Offline, so that npm can't look for our own packages in its registry, where anyone
  // could have published something under their names. What we depend on has to be packed
  // as well, then: the same files that `npm ci` checked against the lockfile.
  npm(["pack", ...dependencies(), "--pack-destination", packed]);
  const tarballs = readdirSync(packed).map((file) => join(packed, file));
  npm(["install", "--global", "--offline", "--prefix", prefix, ...tarballs]);

  const { version } = JSON.parse(readFileSync(join(root, "packages/cli/package.json"), "utf8")) as {
    version: string;
  };
  const passtivus = (...args: string[]) => passtivusWith("", ...args);
  const passtivusWith = (input: string, ...args: string[]) => {
    const { status, stdout, stderr, error } = spawnSync(join(prefix, "bin/passtivus"), args, {
      cwd: folder, // so nothing resolves from the repository
      // Settings that someone saved on this computer would change what it does.
      env: { ...process.env, XDG_CONFIG_HOME: folder, APPDATA: folder },
      encoding: "utf8",
      input,
    });
    if (error) throw error;
    return { status, stdout, stderr };
  };
  const shown = passtivus("--version");
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(shown.stdout, `${version}\n`);

  // Not a terminal, so one passphrase and nothing else.
  const words = passtivus("words");
  assert.equal(words.status, 0, words.stderr);
  assert.match(words.stdout, /^[a-z]+(-[a-z]+)+\n$/);
  assert.equal(words.stderr, "");
  assert.notEqual(passtivus("words").stdout, words.stdout, "two runs gave the same passphrase");

  const { bits } = JSON.parse(passtivus("words", "--json").stdout) as { bits: number };
  assert(bits >= MIN_BITS, `words are only ${bits} bits; they should be at least ${MIN_BITS}`);
  assert.equal(passtivus("words", "--words", "1").status, 2, "a weak passphrase wasn't refused");

  const lines = join(prefix, "lib/node_modules/@passtivus/core/dist/lines");
  if (!existsSync(lines)) {
    const missing = passtivus();
    assert.equal(missing.status, 1, "phrase mode didn't notice that it has no lines");
    assert.match(missing.stderr, /built without the lines/);
    writeMadeUpLines(lines);
  }
  const phrase = passtivus();
  assert.equal(phrase.status, 0, phrase.stderr);
  assert.match(phrase.stdout, /^[a-z]+( [a-z]+){4} \d\d[^\w\s]\n$/);
  assert.equal(phrase.stderr, "");

  // Trying --copy would overwrite the clipboard. Its helper is a file that nothing imports,
  // so make sure that it's there.
  const helper = join(prefix, "lib/node_modules/passtivus/dist/clear-later.js");
  assert(existsSync(helper), "the helper that clears the clipboard is missing");

  const check = passtivusWith(phrase.stdout, "check", "--json");
  assert.equal(check.status, 0, check.stderr);
  const { grievances } = JSON.parse(check.stdout) as { grievances: { kind: string }[] };
  assert(
    grievances.some(({ kind }) => kind === "line"),
    "check didn't recognize a line that phrase had just made",
  );

  const list = join(folder, "list.txt");
  writeFileSync(list, Array.from({ length: 1000 }, (_, i) => `made${spell(i)}`).join("\n"));
  const imported = passtivus("import", list);
  assert.equal(imported.status, 0, imported.stderr);
  assert.match(passtivus("words", "--imported").stdout, /^made[a-j]+(-made[a-j]+)+\n$/);
  return version;
}

/** Spells a number with letters. */
function spell(n: number): string {
  return [...String(n)].map((digit) => "abcdefghij"[Number(digit)]).join("");
}

/** The folders of every package that gets installed along with ours. */
function dependencies(): string[] {
  const { packages } = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")) as {
    packages: Record<string, { dev?: boolean; link?: boolean }>;
  };
  return Object.entries(packages)
    .filter(([path, { dev, link }]) => path.startsWith("node_modules/") && !dev && !link)
    .map(([path]) => `./${path}`);
}

/**
 * CI has no transcripts, so it tries phrase mode on lines like "abca irons a wetsuit twice".
 * Every file is there, as in a real build, or `check` would take the set for missing.
 */
function writeMadeUpLines(folder: string): void {
  const rest = "irons a wetsuit twice while my parrot whistles opera very loudly".split(" ");
  const write = (name: string, contents: unknown) =>
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(contents));
  const lines = (count: number, words: number) =>
    Array.from({ length: count }, (_, i) => [
      [spell(i), ...rest.slice(0, words - 1)].join(" "),
      0,
      0,
      1,
    ]);

  mkdirSync(folder);
  for (let words = MIN_LINE_WORDS; words <= MAX_LINE_WORDS; words++) {
    write(String(words), lines(4096, words));
  }
  write("famous", [["that sandwich hired an agent", 0, 0, 1]]);
  write("credits", { episodes: [["S99E01", "The Wetsuit"]], characters: ["Nobody"] });
}

function npm(args: string[]): string {
  return execFileSync("npm", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}
