/**
 * Copies the generated line pools into core's dist/, which is what ships. Part of
 * `npm run build`. Without them (a fresh clone, or CI) the build still works, but phrase
 * mode doesn't.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sha256 } from "./download.ts";
import { LINES_DIR, type Lock } from "./pools.ts";

const inRepo = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const TARGET = inRepo("packages/core/dist/lines/");

function main(): void {
  // Always start clean, so an old copy can't outlive the pools it was made from.
  rmSync(TARGET, { recursive: true, force: true });
  if (!existsSync(inRepo(LINES_DIR))) {
    console.log(
      "lines: none built yet, so phrase mode won't work. To build them, run:\n" +
        "  npm run corpus:fetch && npm run corpus:build && npm run build",
    );
    return;
  }

  const lock = JSON.parse(readFileSync(inRepo("tools/corpus-builder/pools.lock.json"), "utf8"));
  const pools = Object.entries((lock as Lock).pools).filter(([path]) => path.startsWith(LINES_DIR));
  for (const [path, { sha256: expected }] of pools) {
    if (!existsSync(inRepo(path)) || sha256(readFileSync(inRepo(path), "utf8")) !== expected) {
      throw new Error(`${path} isn't what pools.lock.json expects. Run: npm run corpus:build`);
    }
  }
  mkdirSync(TARGET, { recursive: true });
  for (const [path] of pools) {
    copyFileSync(inRepo(path), `${TARGET}${path.slice(LINES_DIR.length)}`);
  }
}

try {
  main();
} catch (error) {
  console.error(`lines: ${(error as Error).message}`);
  process.exitCode = 1;
}
