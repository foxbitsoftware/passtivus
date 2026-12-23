/**
 * Puts the license in every package, and the README in the command's, because npm takes them from
 * the package's own folder. Part of `npm run build`. Git ignores the copies.
 */
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { absoluteLinks } from "./docs/links.ts";
import { packageFolders } from "./packages.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
for (const name of packageFolders(root)) {
  copyFileSync(`${root}LICENSE`, `${root}packages/${name}/LICENSE`);
}
const readme = readFileSync(`${root}README.md`, "utf8");
writeFileSync(`${root}packages/cli/README.md`, absoluteLinks(readme));
