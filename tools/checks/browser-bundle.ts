/**
 * Proves that core runs in a browser: bundles the built package, then runs the
 * bundle in a bare JavaScript context that has `crypto` but none of Node's globals:
 * no `process`, no `Buffer`, no `require`.
 *
 * Needs a build first: npm run build && npm run check:browser
 */

import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";

/** Bundles an entry file for browsers. Throws on anything it can't include. */
export async function bundleForBrowser(entry: string): Promise<string> {
  const problems: string[] = [];
  const bundle = await rolldown({
    input: entry,
    platform: "browser",
    onLog: (level, log) => {
      if (level === "warn") problems.push(log.message);
    },
  });
  try {
    // Minified, so comments can't trip the checks below.
    const { output } = await bundle.generate({ format: "iife", name: "Passtivus", minify: true });
    const [chunk] = output;
    problems.push(...[...chunk.imports, ...chunk.dynamicImports].map((id) => `imports ${id}`));
    if (output.length > 1) problems.push(`needs ${output.length} files instead of one`);
    if (/\bMath\.random\b/.test(chunk.code)) problems.push("uses Math.random (PLAN.md §5, rule 1)");
    if (problems.length > 0) throw new Error(problems.join("\n"));
    return chunk.code;
  } finally {
    await bundle.close();
  }
}

/** Runs code after the bundle, in a context with only the web's `crypto`. */
export function runInBareContext(bundle: string, code: string): unknown {
  const context = createContext({ crypto: globalThis.crypto });
  return runInContext(`${bundle}\n;${code}`, context, { timeout: 10_000 });
}

/** Bundles the built core and generates a passphrase with it. Returns the bundle. */
export async function checkCore(): Promise<string> {
  const code = await bundleForBrowser(
    fileURLToPath(new URL("../../packages/core/dist/index.js", import.meta.url)),
  );
  const words = runInBareContext(code, "Passtivus.planWords().generate(crypto)");
  if (typeof words !== "string" || !/^[a-z]+(-[a-z]+){7}$/.test(words)) {
    throw new Error("the bundle ran, but didn't generate an 8-word passphrase");
  }
  return code;
}

if (import.meta.main) {
  try {
    const code = await checkCore();
    const kib = (bytes: number) => `${(bytes / 1024).toFixed(1)} KiB`;
    const size = `${kib(code.length)}, ${kib(gzipSync(code).length)} gzipped`;
    console.log(`browser: core bundles and generates without Node (${size}).`);
  } catch (error) {
    console.error(`browser: core doesn't run in a browser.\n${(error as Error).message}`);
    process.exitCode = 1;
  }
}
