/**
 * Runs the browser check on the built core. See browser-bundle.ts for what it does.
 * Needs a build first: npm run build && npm run check:browser
 *
 * This is a file of its own, rather than an `import.meta.main` block, because Node
 * 24.0 and 24.1 don't have that property: the check would pass without running.
 */

import { gzipSync } from "node:zlib";
import { checkCore } from "./browser-bundle.ts";

try {
  const code = await checkCore();
  const kib = (bytes: number) => `${(bytes / 1024).toFixed(1)} KiB`;
  const size = `${kib(code.length)}, ${kib(gzipSync(code).length)} gzipped`;
  console.log(`browser: core bundles and generates without Node (${size}).`);
} catch (error) {
  console.error(`browser: core doesn't run in a browser.\n${(error as Error).message}`);
  process.exitCode = 1;
}
