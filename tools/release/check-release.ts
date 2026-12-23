/**
 * Whether what's checked out can be released: node tools/release/check-release.ts v1.0.0
 * The release workflow asks this first (.github/workflows/release.yml). It needs no `npm ci`.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packageFolders } from "../packages.ts";
import { type Manifest, problemsWith } from "./release.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const [tag = ""] = process.argv.slice(2);

const packages = packageFolders(root).map(
  (name) => JSON.parse(readFileSync(`${root}packages/${name}/package.json`, "utf8")) as Manifest,
);
const problems = problemsWith(tag, packages);
const onMain = spawnSync("git", ["merge-base", "--is-ancestor", "HEAD", "origin/main"], {
  cwd: root,
});
if (onMain.status !== 0) problems.push("this commit isn't on main");

if (problems.length > 0) {
  console.error(`release: ${tag} can't be released:\n  ${problems.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log(`release: ${tag} is ready.`);
}
