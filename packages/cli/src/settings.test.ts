import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SettingsError } from "@passtivus/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFile } from "./import.ts";
import {
  homeFolder,
  parseSettings,
  settingsFile,
  settingsPath,
  settingsText,
  withSaved,
} from "./settings.ts";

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

describe("without a home folder", () => {
  const none = homeFolder(() => {
    throw new Error("ENOENT: uv_os_homedir");
  });

  it("only finds settings where the environment says they are", () => {
    expect(none).toBeUndefined();
    expect(homeFolder(() => "")).toBeUndefined(); // or it would look in the current folder
    expect(settingsPath("linux", {}, none)).toBeUndefined();
    expect(settingsPath("win32", {}, none)).toBeUndefined();
    expect(settingsPath("linux", { XDG_CONFIG_HOME: "/etc/art" }, none)).toBe(
      "/etc/art/passtivus/settings.json",
    );
  });

  it("there are no settings, and saving some says why it can't", () => {
    const file = settingsFile(undefined);
    expect(file.read()).toBeUndefined();
    expect(() => file.write("{}")).toThrow("there's no home folder");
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

  it("leaves the old settings alone if saving fails half way", () => {
    const path = join(folder, "settings.json");
    const file = settingsFile(path);
    file.write("old");
    // In the way of the new file, as a full disk would be.
    mkdirSync(`${path}.${process.pid}.tmp`);
    expect(() => file.write("new")).toThrow("Couldn't save the settings");
    expect(file.read()).toBe("old");
  });

  it("leaves nothing else behind, and keeps a link a link", () => {
    writeFileSync(join(folder, "dotfile.json"), "old");
    const link = join(folder, "settings.json");
    symlinkSync("dotfile.json", link);
    settingsFile(link).write("new");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(folder, "dotfile.json"), "utf8")).toBe("new");
    expect(readdirSync(folder).sort()).toEqual(["dotfile.json", "settings.json"]);
  });

  it("has no settings where a file is in the way of the folder", () => {
    writeFileSync(join(folder, "file"), "");
    expect(settingsFile(join(folder, "file", "settings.json")).read()).toBeUndefined();
  });

  it("reads UTF-16, which is what > makes in Windows PowerShell", () => {
    const path = join(folder, "exported.json");
    const utf16 = Buffer.from('\uFEFF{ "sep": "·" }\r\n', "utf16le");
    for (const bytes of [utf16, Buffer.from(utf16).swap16()]) {
      writeFileSync(path, bytes);
      expect(readFile(path)).toBe('{ "sep": "·" }\r\n');
    }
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
      used: saved,
    });
    expect(withSaved({ bits: "60", imported: true, lowercase: true, sep: "" }, saved)).toEqual({
      options: { bits: "60", imported: true, lowercase: true, sep: "" },
      used: {},
    });
  });
});

describe("the show's names", () => {
  const show = { "no-double-dip": true, "close-talker": true, "low-talker": false, bits: 80 };
  const plain = { "no-repeats": true, sep: "", bits: 80 };

  it("work in settings, and are the ones that get saved", () => {
    const settings = parseSettings(JSON.stringify({ words: show }));
    expect(settings).toEqual({ words: { "no-repeats": true, sep: "", bits: "80" } });
    expect(parseSettings(JSON.stringify({ words: plain }))).toEqual(settings);
    expect(JSON.parse(settingsText(settings))).toEqual({
      words: { "no-double-dip": true, "close-talker": true, bits: 80 },
    });
    expect(JSON.parse(settingsText({ phrase: { sep: "-", lowercase: true } }))).toEqual({
      phrase: { sep: "-", "low-talker": true },
    });
  });

  it("follow the same rules as the plain ones", () => {
    for (const phrase of [show, plain]) {
      expect(() => parseSettings(JSON.stringify({ phrase }))).toThrow(
        `can't be saved for "phrase"`,
      );
    }
    expect(() => parseSettings('{ "words": { "close-talker": true, "sep": "-" } }')).toThrow(
      "--close-talker means --sep",
    );
    expect(() => parseSettings('{ "words": { "constructor": true } }')).toThrow("can't be saved");
  });
});
