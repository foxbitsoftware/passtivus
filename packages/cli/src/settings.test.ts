import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SettingsError } from "@passtivus/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFile } from "./import.ts";
import { settingsFile, settingsPath, withSaved } from "./settings.ts";

describe("settingsPath", () => {
  it.each([
    ["linux", {}, "/home/art/.config/passtivus/settings.json"],
    ["darwin", {}, "/home/art/.config/passtivus/settings.json"],
    ["linux", { XDG_CONFIG_HOME: "/etc/art" }, "/etc/art/passtivus/settings.json"],
    ["linux", { XDG_CONFIG_HOME: "art" }, "/home/art/.config/passtivus/settings.json"],
    ["linux", { XDG_CONFIG_HOME: "" }, "/home/art/.config/passtivus/settings.json"],
  ] as const)("on %s, with %j, is %s", (platform, env, path) => {
    expect(settingsPath(platform, env, "/home/art")).toBe(path);
  });

  it("is with the other programs' settings on Windows", () => {
    const home = "C:\\Users\\art";
    const roaming = `${home}\\AppData\\Roaming\\passtivus\\settings.json`;
    expect(settingsPath("win32", {}, home)).toBe(roaming);
    expect(settingsPath("win32", { APPDATA: "D:\\art" }, home)).toBe(
      "D:\\art\\passtivus\\settings.json",
    );
  });
});

describe("files", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "passtivus-"));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("keeps settings in a folder it makes itself", () => {
    const file = settingsFile(join(folder, "a", "b", "settings.json"));
    expect(file.read()).toBeUndefined();
    file.write("{}\n");
    expect(file.read()).toBe("{}\n");
  });

  it("explains what it can't read or save", () => {
    writeFileSync(join(folder, "file"), "");
    expect(() => settingsFile(folder).read()).toThrow(SettingsError);
    expect(() => settingsFile(join(folder, "file", "settings.json")).write("{}")).toThrow(
      "Couldn't save the settings",
    );
    expect(() => readFile(join(folder, "nope"))).toThrow("there's no file called");
    expect(() => readFile(folder)).toThrow("couldn't read");
  });
});

describe("withSaved", () => {
  it("lets typed options win, and drops saved ones that they rule out", () => {
    const saved = { words: "8", character: "Jerry", caps: "2", sep: "." };
    expect(withSaved({}, saved)).toEqual({
      options: saved,
      used: ["words", "character", "caps", "sep"],
    });
    expect(withSaved({ bits: "60", imported: true, lowercase: true, sep: "" }, saved)).toEqual({
      options: { bits: "60", imported: true, lowercase: true, sep: "" },
      used: [],
    });
  });
});
