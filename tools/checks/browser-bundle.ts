/**
 * Proves that core runs in a browser: bundles the built package, then runs the
 * bundle in a bare JavaScript context that has `crypto` but none of Node's globals:
 * no `process`, no `Buffer`, no `require`.
 *
 * check-browser.ts runs it.
 */

import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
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
    if (/\bMath\.random\b/.test(chunk.code))
      problems.push("uses Math.random, which can be predicted");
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

/** Bundles the built core and generates a passphrase in each mode with it. Returns the bundle. */
export async function checkCore(): Promise<string> {
  const code = await bundleForBrowser(
    fileURLToPath(new URL("../../packages/core/dist/index.js", import.meta.url)),
  );
  const words = runInBareContext(code, "Passtivus.planWords().generate(crypto)");
  if (typeof words !== "string" || !/^[a-z]+(-[a-z]+){5}$/.test(words)) {
    throw new Error("the bundle ran, but didn't generate a 6-word passphrase");
  }
  const phrase = runInBareContext(
    code,
    `const line = { text: "nobody irons a wetsuit twice", credit: {} };
     const pool = new Passtivus.LinePool("line", [line]);
     Passtivus.planPhrase({ pool, force: true }).generate(crypto).passphrase`,
  );
  if (typeof phrase !== "string" || !/^nobody irons a wetsuit twice \d\d[^\w\s]$/.test(phrase)) {
    throw new Error("the bundle ran, but didn't generate a phrase");
  }
  return code;
}
