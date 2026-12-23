/**
 * Removes every package's build output. `tsc -b --clean` only deletes outputs
 * of current sources, so files left by renamed or deleted sources would
 * otherwise end up in a packed tarball.
 */
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packageFolders } from "./packages.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const packages = `${root}packages/`;
for (const name of packageFolders(root)) {
  rmSync(`${packages}${name}/dist`, { recursive: true, force: true });
  rmSync(`${packages}${name}/tsconfig.tsbuildinfo`, { force: true });
  rmSync(`${packages}${name}/LICENSE`, { force: true });
}
// The other packages have a README of their own; this one is a copy (copy-docs.ts).
rmSync(`${packages}cli/README.md`, { force: true });
