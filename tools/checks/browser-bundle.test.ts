import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundleForBrowser, runInBareContext } from "./browser-bundle.ts";

let folder: string;
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "passtivus-bundle-"));
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

function entry(source: string): string {
  const file = join(folder, `${crypto.randomUUID()}.js`);
  writeFileSync(file, source);
  return file;
}

describe("browser bundle check", () => {
  it("accepts code that only needs crypto", async () => {
    const bundle = await bundleForBrowser(
      entry("export const draw = () => crypto.getRandomValues(new Uint32Array(1)).length;"),
    );
    expect(runInBareContext(bundle, "Passtivus.draw()")).toBe(1);
  });

  it.each([
    ["a node: import", 'import { readFileSync } from "node:fs"; export const f = readFileSync;'],
    ["a bare Node import", 'import { join } from "path"; export const f = join;'],
    ["a lazy Node import", 'export const f = () => import("node:os");'],
    ["a missing package", 'import x from "no-such-package"; export const f = x;'],
    ["Math.random", "export const f = () => Math.random();"],
  ])("rejects %s", async (_, source) => {
    await expect(bundleForBrowser(entry(source))).rejects.toThrow();
  });

  it.each(["process", "Buffer", "require", "setImmediate"])(
    "has no %s at run time",
    async (name) => {
      const bundle = await bundleForBrowser(entry(`export const f = () => ${name}.toString();`));
      expect(() => runInBareContext(bundle, "Passtivus.f()")).toThrow(/is not defined/);
    },
  );
});
