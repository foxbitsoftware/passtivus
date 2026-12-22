/**
 * Packs the packages, installs the tarballs into an empty folder the way a person
 * would, and runs the installed command. This catches what tests of the sources
 * can't: a file missing from the tarball, a broken bin entry, or test code that ships.
 *
 * Needs a build first: npm run build && npm run check:package
 */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MIN_BITS = 70;
/** All a package may contain. npm adds the README and license if there are any. */
const ALLOWED = /^(dist\/(?!.*\.test\.).+\.(js|d\.ts)(\.map)?|package\.json|README\.md|LICENSE)$/;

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

  // Offline, because core isn't on npm: both tarballs have to go in together.
  const tarballs = readdirSync(packed).map((file) => join(packed, file));
  npm(["install", "--global", "--offline", "--prefix", prefix, ...tarballs]);

  const { version } = JSON.parse(readFileSync(join(root, "packages/cli/package.json"), "utf8")) as {
    version: string;
  };
  const passtivus = (...args: string[]) => {
    const { status, stdout, stderr, error } = spawnSync(join(prefix, "bin/passtivus"), args, {
      cwd: folder, // so nothing resolves from the repository
      encoding: "utf8",
    });
    if (error) throw error;
    return { status, stdout, stderr };
  };
  const shown = passtivus("--version");
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(shown.stdout, `${version}\n`);

  // Not a terminal, so one passphrase and nothing else.
  const plain = passtivus();
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /^[a-z]+(-[a-z]+)+\n$/);
  assert.equal(plain.stderr, "");
  assert.notEqual(passtivus().stdout, plain.stdout, "two runs gave the same passphrase");

  const { bits } = JSON.parse(passtivus("--json").stdout) as { bits: number };
  assert(bits >= MIN_BITS, `the default is only ${bits} bits; it should be at least ${MIN_BITS}`);
  assert.equal(passtivus("--words", "1").status, 2, "a weak passphrase wasn't refused");
  return version;
}

function npm(args: string[]): string {
  return execFileSync("npm", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}
