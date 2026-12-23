import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Edition, makeEdition } from "./library/edition.ts";
import { SOURCE, sha256 } from "./library/source.ts";
import { dataFolder, makeShelf } from "./shelf.ts";

describe("dataFolder", () => {
  it.each([
    ["linux", {}, "/home/art/.local/share/passtivus"],
    ["darwin", {}, "/home/art/.local/share/passtivus"],
    ["linux", { XDG_DATA_HOME: "/data/art" }, "/data/art/passtivus"],
    ["linux", { XDG_DATA_HOME: "art" }, "/home/art/.local/share/passtivus"],
    ["linux", { XDG_DATA_HOME: "" }, "/home/art/.local/share/passtivus"],
  ] as const)("on %s, with %j, is %s", (platform, env, folder) => {
    expect(dataFolder(platform, env, "/home/art")).toBe(folder);
  });

  it("stays on this computer on Windows, instead of roaming", () => {
    const home = "C:\\Users\\art";
    expect(dataFolder("win32", {}, home)).toBe(`${home}\\AppData\\Local\\passtivus`);
    expect(dataFolder("win32", { LOCALAPPDATA: "D:\\art" }, home)).toBe("D:\\art\\passtivus");
  });

  it("is nowhere without a home folder, unless the environment says where", () => {
    expect(dataFolder("linux", {}, undefined)).toBeUndefined();
    expect(dataFolder("win32", {}, undefined)).toBeUndefined();
    expect(dataFolder("linux", { XDG_DATA_HOME: "/data" }, undefined)).toBe("/data/passtivus");
  });
});

describe("the shelf", () => {
  const files = new Map([
    ["5", '["a line"]\n'],
    ["credits", '{ "source": "made up" }\n'],
  ]);
  const editionOf = (contents: ReadonlyMap<string, string>): Edition =>
    makeEdition(
      SOURCE,
      Object.fromEntries(
        [...contents].map(([name, text]) => [name, { size: 1, sha256: sha256(text) }]),
      ),
    );
  const edition = editionOf(files);
  const newer = editionOf(new Map([...files, ["5", '["another line"]\n']]));

  let folder: string;
  beforeEach(() => {
    folder = join(mkdtempSync(join(tmpdir(), "passtivus-shelf-")), "data");
  });
  afterEach(() => rmSync(join(folder, ".."), { recursive: true, force: true }));

  it("is empty at first, and says how to fill it", () => {
    const shelf = makeShelf(folder, edition);
    expect(shelf.isComplete()).toBe(false);
    expect(() => shelf.read("credits")).toThrow(
      /^the lines from the show aren't here yet\.\nTo get them: passtivus library-card\n/,
    );
  });

  it("gives back what was put there", () => {
    const shelf = makeShelf(folder, edition);
    shelf.save(files);
    expect(shelf.isComplete()).toBe(true);
    expect(shelf.read("5")).toEqual(["a line"]);
    expect(readdirSync(folder)).toEqual([`lines-${edition.id}`]);
    expect(shelf.path).toBe(join(folder, `lines-${edition.id}`));
  });

  it("notices when another version's lines are there, and replaces them", () => {
    makeShelf(folder, edition).save(files);
    const shelf = makeShelf(folder, newer);
    expect(shelf.isComplete()).toBe(false);
    expect(() => shelf.read("5")).toThrow("this version needs a newer set of the lines");
    shelf.save(new Map([...files, ["5", '["another line"]\n']]));
    expect(shelf.read("5")).toEqual(["another line"]);
    expect(readdirSync(folder)).toEqual([`lines-${newer.id}`]);
  });

  it.each(["", '["a li', "{}", '["a line that someone added"]\n'])(
    "notices when a file was changed to %j, and repairs it",
    (text) => {
      const shelf = makeShelf(folder, edition);
      shelf.save(files);
      writeFileSync(join(shelf.path, "5.json"), text);
      expect(() => shelf.read("5")).toThrow("the lines from the show are damaged");
      expect(shelf.isComplete()).toBe(false);
      shelf.save(files);
      expect(shelf.isComplete()).toBe(true);
    },
  );

  it("throws away drafts that never got finished, and nothing else", () => {
    mkdirSync(join(folder, `lines-${edition.id}.Ab12cD`), { recursive: true });
    mkdirSync(join(folder, "lines-of-my-own"));
    writeFileSync(join(folder, "notes.txt"), "mine");
    const shelf = makeShelf(folder, edition);
    expect(() => shelf.read("5")).toThrow("aren't here yet");
    shelf.save(files);
    expect(readdirSync(folder).sort()).toEqual(
      [`lines-${edition.id}`, "lines-of-my-own", "notes.txt"].sort(),
    );
  });

  it("keeps what it has if saving fails, and says why", () => {
    const shelf = makeShelf(folder, edition);
    shelf.save(files);
    // A folder where a file should go.
    const broken = new Map([...files, ["no/such/folder", ""]]);
    expect(() => shelf.save(broken)).toThrow(/^Couldn't save the lines in .* \(ENOENT\)$/);
    expect(shelf.isComplete()).toBe(true);
    expect(readdirSync(folder)).toEqual([`lines-${edition.id}`]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "doesn't take a file it can't open for one that isn't there",
    () => {
      const shelf = makeShelf(folder, edition);
      shelf.save(files);
      chmodSync(join(shelf.path, "5.json"), 0o000);
      expect(() => shelf.read("5")).toThrow(/^Couldn't read the lines in .* \(EACCES\)$/);
    },
  );

  it("has no lines without a home folder, and says why it can't save any", () => {
    const shelf = makeShelf(undefined, edition);
    expect(shelf.isComplete()).toBe(false);
    expect(() => shelf.read("5")).toThrow("aren't here yet");
    expect(() => shelf.save(files)).toThrow("there's no home folder");
  });

  it("has a file where its folder should be", () => {
    mkdirSync(join(folder, ".."), { recursive: true });
    writeFileSync(folder, "a file");
    const shelf = makeShelf(folder, edition);
    expect(() => shelf.read("5")).toThrow("aren't here yet");
    expect(() => shelf.save(files)).toThrow(/Couldn't save the lines/);
    expect(readFileSync(folder, "utf8")).toBe("a file");
  });
});
