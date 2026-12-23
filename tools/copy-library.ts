/**
 * Copies what library-card reads next to its compiled code: the word lists and the lock. Part of
 * `npm run build`, because tsc only handles code.
 */
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const inPackages = (path: string) => fileURLToPath(new URL(`../packages/${path}`, import.meta.url));

for (const name of ["config", "pools.lock.json"]) {
  const target = inPackages(`cli/dist/library/${name}`);
  // Start clean, so a list that no longer exists doesn't ship.
  rmSync(target, { recursive: true, force: true });
  cpSync(inPackages(`cli/src/library/${name}`), target, { recursive: true });
}
// Builds used to put the lines from the show here. They must never ship.
rmSync(inPackages("core/dist/lines"), { recursive: true, force: true });
