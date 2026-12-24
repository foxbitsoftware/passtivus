/**
 * Leak guard. See leaks.ts for the rules.
 *
 *   node tools/guards/guard.ts --staged         staged files (pre-commit hook)
 *   node tools/guards/guard.ts --identity       the commit's author and committer (commit-msg hook)
 *   node tools/guards/guard.ts --all            tracked files + who every commit is by (CI)
 *   node tools/guards/guard.ts --ours <range>   commits that only the owner can have pushed (CI)
 *
 * Sets process.exitCode instead of calling process.exit, so the report is
 * never cut short when stderr is a pipe.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  checkEmail,
  checkFile,
  checkIdentity,
  type Finding,
  isOwnersRemote,
  readIdent,
} from "./leaks.ts";

function git(args: string[]): Buffer {
  return execFileSync("git", args, { maxBuffer: 256 * 1024 * 1024 });
}

function gitList(args: string[], separator: string): string[] {
  return git(args).toString("utf8").split(separator).filter(Boolean);
}

/** Staged files, every status but deletions (type changes included). */
function checkStaged(findings: Finding[]): string {
  const paths = gitList(["diff", "--cached", "--name-only", "-z", "--diff-filter=d"], "\0");
  for (const path of paths) {
    findings.push(...checkFile(path, git(["show", `:${path}`])));
  }
  return `${paths.length} file(s)`;
}

/**
 * The identity the commit will actually carry. `git var` reflects --author,
 * --amend, GIT_AUTHOR_EMAIL / GIT_COMMITTER_EMAIL and EMAIL, not just
 * user.email. Run from commit-msg: every git version has settled the author
 * by then, while older ones haven't when pre-commit runs.
 */
function checkCommitting(findings: Finding[]): string {
  const isOwners = pushesHere();
  for (const role of ["AUTHOR", "COMMITTER"]) {
    let reason: string | undefined;
    try {
      const who = readIdent(git(["var", `GIT_${role}_IDENT`]).toString("utf8"));
      reason = isOwners ? checkEmail(who.email) : checkIdentity(who);
      if (reason && isOwners) reason += ". If you're not the owner, point origin to your fork";
    } catch {
      reason = "git doesn't know who this is. Set user.name and user.email";
    }
    if (reason) findings.push({ path: `commit ${role.toLowerCase()}`, reason });
  }
  return "";
}

/** Whether this clone pushes to this repository. A contributor's pushes to a fork. */
function pushesHere(): boolean {
  try {
    const url = execFileSync("git", ["remote", "get-url", "--push", "origin"], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    return isOwnersRemote(url.toString("utf8"));
  } catch {
    return false; // No remote called "origin".
  }
}

/** Every tracked file in the working tree, and who every commit is by. */
function checkAll(findings: Finding[]): string {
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
  return `${files} file(s)`;
}

/**
 * Commits on a branch of this repository. Contributors can only push to a fork, so these have to
 * be no-reply addresses under any name.
 */
function checkOurs(findings: Finding[]): string {
  const [range] = process.argv.slice(3);
  if (!range) throw new Error("--ours needs a range of commits, such as origin/main..HEAD");
  const commits = gitList(["log", "--format=%h %ae %ce", range, "--"], "\n");
  for (const commit of commits) {
    const [hash, ...emails] = commit.split(" ");
    for (const email of new Set(emails)) {
      const reason = checkEmail(email);
      if (reason) findings.push({ path: `commit ${hash}`, reason });
    }
  }
  return `${commits.length} commit(s)`;
}

function main(mode: string | undefined): number {
  const checks = new Map<string, (findings: Finding[]) => string>([
    ["--staged", checkStaged],
    ["--identity", checkCommitting],
    ["--all", checkAll],
    ["--ours", checkOurs],
  ]);
  const check = mode === undefined ? undefined : checks.get(mode);
  if (!check) {
    const usage = "--staged | --identity | --all | --ours <range>";
    process.stderr.write(`usage: node tools/guards/guard.ts ${usage}\n`);
    return 1;
  }
  const findings: Finding[] = [];
  const checked = check(findings);
  if (findings.length > 0) {
    process.stderr.write(`guard: ${findings.length} problem(s) found:\n`);
    for (const { path, reason } of findings) process.stderr.write(`  ${path}: ${reason}\n`);
    process.stderr.write("CONTRIBUTING.md says what doesn't belong here, and why.\n");
    return 1;
  }
  if (checked) process.stderr.write(`guard: ${checked} checked, nothing leaking.\n`);
  return 0;
}

process.exitCode = main(process.argv[2]);
