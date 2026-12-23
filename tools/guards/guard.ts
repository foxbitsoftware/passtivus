/**
 * Leak guard. See leaks.ts for the rules.
 *
 *   node tools/guards/guard.ts --staged     staged files (pre-commit hook)
 *   node tools/guards/guard.ts --identity   the commit's author and committer (commit-msg hook)
 *   node tools/guards/guard.ts --all        tracked files + who every commit is by (CI)
 *
 * Sets process.exitCode instead of calling process.exit, so the report is
 * never cut short when stderr is a pipe.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkFile, checkIdentity, type Finding, readIdent } from "./leaks.ts";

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
  return paths.length;
}

/**
 * The identity the commit will actually carry. `git var` reflects --author,
 * --amend, GIT_AUTHOR_EMAIL / GIT_COMMITTER_EMAIL and EMAIL, not just
 * user.email. Run from commit-msg: every git version has settled the author
 * by then, while older ones haven't when pre-commit runs.
 */
function checkCommitting(findings: Finding[]): number {
  for (const role of ["AUTHOR", "COMMITTER"]) {
    let reason: string | undefined;
    try {
      reason = checkIdentity(readIdent(git(["var", `GIT_${role}_IDENT`]).toString("utf8")));
    } catch {
      reason = "git doesn't know who this is. Set user.name and user.email";
    }
    if (reason) findings.push({ path: `commit ${role.toLowerCase()}`, reason });
  }
  return 0;
}

/** Every tracked file in the working tree, and who every commit is by. */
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
  const people = gitList(["log", "--all", "--format=%an <%ae>%n%cn <%ce>"], "\n");
  for (const person of new Set(people)) {
    const reason = checkIdentity(readIdent(person));
    if (reason) findings.push({ path: "commit history", reason });
  }
  return files;
}

function main(mode: string | undefined): number {
  const checks = new Map<string, (findings: Finding[]) => number>([
    ["--staged", checkStaged],
    ["--identity", checkCommitting],
    ["--all", checkAll],
  ]);
  const check = mode === undefined ? undefined : checks.get(mode);
  if (!check) {
    process.stderr.write("usage: node tools/guards/guard.ts --staged | --identity | --all\n");
    return 1;
  }
  const findings: Finding[] = [];
  const files = check(findings);
  if (findings.length > 0) {
    process.stderr.write(`guard: ${findings.length} problem(s) found:\n`);
    for (const { path, reason } of findings) process.stderr.write(`  ${path}: ${reason}\n`);
    process.stderr.write("See PLAN.md §11 (Private now, public-ready).\n");
    return 1;
  }
  if (mode !== "--identity") {
    process.stderr.write(`guard: ${files} file(s) checked, nothing leaking.\n`);
  }
  return 0;
}

process.exitCode = main(process.argv[2]);
