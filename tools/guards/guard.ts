/**
 * Leak guard. See leaks.ts for the rules.
 *
 *   node tools/guards/guard.ts --staged   staged files + configured email (pre-commit hook)
 *   node tools/guards/guard.ts --all      tracked files + every commit's emails (CI)
 *
 * Sets process.exitCode instead of calling process.exit, so the report is
 * never cut short when stderr is a pipe.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkEmail, checkFile, type Finding } from "./leaks.ts";

function git(args: string[]): Buffer {
  return execFileSync("git", args, { maxBuffer: 256 * 1024 * 1024 });
}

function gitList(args: string[], separator: string): string[] {
  return git(args).toString("utf8").split(separator).filter(Boolean);
}

/** Staged files, every status but deletions (type changes included). */
function checkStaged(findings: Finding[]): number {
  const paths = gitList(["diff", "--cached", "--name-only", "-z", "--diff-filter=d"], "\0");
  for (const path of paths) {
    findings.push(...checkFile(path, git(["show", `:${path}`])));
  }
  let email = "";
  try {
    email = git(["config", "user.email"]).toString("utf8");
  } catch {
    // Unset: reported below as "(no address)".
  }
  const reason = checkEmail(email);
  if (reason) findings.push({ path: "git config user.email", reason });
  return paths.length;
}

/** Every tracked file in the working tree, and every commit's emails. */
function checkAll(findings: Finding[]): number {
  let files = 0;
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
  for (const email of new Set(gitList(["log", "--all", "--format=%ae%n%ce"], "\n"))) {
    const reason = checkEmail(email);
    if (reason) findings.push({ path: "commit history", reason });
  }
  return files;
}

function main(mode: string | undefined): number {
  if (mode !== "--staged" && mode !== "--all") {
    process.stderr.write("usage: node tools/guards/guard.ts --staged | --all\n");
    return 1;
  }
  const findings: Finding[] = [];
  const files = mode === "--staged" ? checkStaged(findings) : checkAll(findings);
  if (findings.length > 0) {
    process.stderr.write(`guard: ${findings.length} problem(s) found:\n`);
    for (const { path, reason } of findings) process.stderr.write(`  ${path}: ${reason}\n`);
    process.stderr.write("See PLAN.md §11 (Private now, public-ready).\n");
    return 1;
  }
  process.stderr.write(`guard: ${files} file(s) checked, nothing leaking.\n`);
  return 0;
}

process.exitCode = main(process.argv[2]);
