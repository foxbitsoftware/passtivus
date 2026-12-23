import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { packageFolders } from "./packages.ts";

describe("packageFolders", () => {
  it("leaves out files, such as the one that Finder makes", () => {
    const root = mkdtempSync(join(tmpdir(), "passtivus-packages-"));
    try {
      mkdirSync(join(root, "packages", "core"), { recursive: true });
      writeFileSync(join(root, "packages", ".DS_Store"), "");
      expect(packageFolders(`${root}/`)).toEqual(["core"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("finds the ones here", () => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    expect(packageFolders(root)).toEqual(expect.arrayContaining(["cli", "core", "estimate"]));
  });
});
