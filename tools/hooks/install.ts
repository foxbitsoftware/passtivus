/**
 * Points git at the hooks in .githooks/. Run once per clone: npm run setup:hooks
 * (Install scripts are off in .npmrc, so npm install doesn't do this for you.)
 *
 * Refuses to replace a different core.hooksPath (a global one included, which
 * a repo setting would shadow) unless run with --force.
 */
import { execFileSync } from "node:child_process";

function git(args: string[]): string | undefined {
  try {
    return execFileSync("git", args, { stdio: ["ignore", "pipe", "ignore"] })
      .toString("utf8")
      .trim();
  } catch {
    return undefined;
  }
}

function main(argv: string[]): number {
  if (git(["rev-parse", "--is-inside-work-tree"]) !== "true") {
    process.stderr.write("setup:hooks: not a git checkout, so there is nothing to set up.\n");
    return 0;
  }

  const current = git(["config", "core.hooksPath"]);
  if (current && current !== ".githooks" && !argv.includes("--force")) {
    process.stderr.write(
      `setup:hooks: core.hooksPath is already "${current}". Pointing it at .githooks would stop those hooks from running in this repo.\n` +
        "To switch anyway: npm run setup:hooks -- --force\n",
    );
    return 1;
  }

  execFileSync("git", ["config", "core.hooksPath", ".githooks"]);
  process.stderr.write(
    "setup:hooks: git now runs the hooks in .githooks/ (pre-commit, commit-msg, pre-merge-commit).\n",
  );
  if (!commandExists("gitleaks")) {
    process.stderr.write(
      "setup:hooks: gitleaks isn't installed, so the hook will skip the local secret scan. Install it with: brew install gitleaks\n",
    );
  }
  return 0;
}

function commandExists(command: string): boolean {
  try {
    execFileSync(command, ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

process.exitCode = main(process.argv.slice(2));
