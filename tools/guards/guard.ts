/**
 * Leak guard. See leaks.ts for the rules.
 *
 *   node tools/guards/guard.ts --staged   staged files + configured email (pre-commit hook)
 *   node tools/guards/guard.ts --all      tracked files + every commit's emails (CI)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkEmail, checkFile, type Finding } from "./leaks.ts";

const mode = process.argv[2];
if (mode !== "--staged" && mode !== "--all") {
  process.stderr.write("usage: node tools/guards/guard.ts --staged | --all\n");
  process.exit(1);
}

function git(args: string[]): Buffer {
  return execFileSync("git", args, { maxBuffer: 256 * 1024 * 1024 });
}

function gitList(args: string[], separator: string): string[] {
  return git(args).toString("utf8").split(separator).filter(Boolean);
}

const findings: Finding[] = [];
let files = 0;

if (mode === "--staged") {
  for (const path of gitList(
    ["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"],
    "\0",
  )) {
    files++;
    findings.push(...checkFile(path, git(["show", `:${path}`])));
  }
  let email = "";
  try {
    email = git(["config", "user.email"]).toString("utf8");
  } catch {
    // Unset: reported below as "(no address)".
  }
  const reason = checkEmail(email);
  if (reason) {
    findings.push({ path: "git config user.email", reason });
  }
} else {
  for (const path of gitList(["ls-files", "-z"], "\0")) {
    let content: Buffer;
    try {
      content = readFileSync(path);
    } catch {
      continue; // Deleted in the working tree, or a submodule.
    }
    files++;
    findings.push(...checkFile(path, content));
  }
  const emails = new Set(gitList(["log", "--all", "--format=%ae%n%ce"], "\n"));
  for (const email of emails) {
    const reason = checkEmail(email);
    if (reason) findings.push({ path: "commit history", reason });
  }
}

if (findings.length > 0) {
  process.stderr.write(`guard: ${findings.length} problem(s) found:\n`);
  for (const { path, reason } of findings) process.stderr.write(`  ${path}: ${reason}\n`);
  process.stderr.write("See PLAN.md §11 (Private now, public-ready).\n");
  process.exit(1);
}
process.stderr.write(`guard: ${files} file(s) checked, nothing leaking.\n`);
