/**
 * Removes every package's build output. `tsc -b --clean` only deletes outputs
 * of current sources, so files left by renamed or deleted sources would
 * otherwise end up in a packed tarball.
 */
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../packages/", import.meta.url));
for (const name of readdirSync(packages)) {
  rmSync(`${packages}${name}/dist`, { recursive: true, force: true });
  rmSync(`${packages}${name}/tsconfig.tsbuildinfo`, { force: true });
  rmSync(`${packages}${name}/LICENSE`, { force: true });
}
// The other packages have a README of their own; this one is a copy (copy-docs.ts).
rmSync(`${packages}cli/README.md`, { force: true });
