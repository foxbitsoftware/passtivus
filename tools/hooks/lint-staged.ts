/**
 * Lints and format-checks exactly what is staged, for the pre-commit hook.
 *
 * Biome's own --staged flag picks the staged file names but reads their
 * working-tree copies, which differ from the commit when a file is only
 * partly staged. This exports the staged versions (and the staged biome.json)
 * to a temporary folder, keeping their paths, and checks them there.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function main(): number {
  const staged = execFileSync("git", ["diff", "--cached", "--name-only", "-z", "--diff-filter=d"])
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
  if (staged.length === 0) return 0;

  const root = execFileSync("git", ["rev-parse", "--show-toplevel"]).toString("utf8").trim();
  const biome = join(root, "node_modules", "@biomejs", "biome", "bin", "biome");
  const dir = mkdtempSync(join(tmpdir(), "passtivus-staged-"));
  try {
    const paths = [...new Set([...staged, "biome.json"])];
    execFileSync("git", ["checkout-index", `--prefix=${dir}/`, "-z", "--stdin"], {
      input: paths.join("\0"),
    });
    const result = spawnSync(
      process.execPath,
      [
        biome,
        "check",
        "--vcs-enabled=false",
        "--no-errors-on-unmatched",
        "--files-ignore-unknown=true",
        ...staged,
      ],
      { cwd: dir, stdio: "inherit" },
    );
    if (result.error) throw result.error;
    return result.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

process.exitCode = main();
