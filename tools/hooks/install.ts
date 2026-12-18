/**
 * Points git at the hooks in .githooks/. Run once per clone: npm run setup:hooks
 * (Install scripts are off in .npmrc, so npm install doesn't do this for you.)
 */
import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
} catch {
  process.stderr.write("setup:hooks: not a git checkout, so there is nothing to set up.\n");
  process.exit(0);
}

execFileSync("git", ["config", "core.hooksPath", ".githooks"]);
process.stderr.write("setup:hooks: git now runs .githooks/pre-commit before each commit.\n");

try {
  execFileSync("gitleaks", ["version"], { stdio: "ignore" });
} catch {
  process.stderr.write(
    "setup:hooks: gitleaks isn't installed, so the hook will skip the local secret scan. Install it with: brew install gitleaks\n",
  );
}
