import { describe, expect, it } from "vitest";
import { FIVE_WORDS, madeUpLines } from "../../test/made-up-lines.ts";
import { type Line, LinePool, readLines } from "./pool.ts";

const pool = (...texts: string[]) => new LinePool("line", madeUpLines(...texts));

describe("LinePool", () => {
  it("counts its lines, and lists their lengths once each", () => {
    expect(pool(...FIVE_WORDS)).toMatchObject({ size: 4, lengths: [5] });
    expect(pool("nobody irons a wetsuit", "ban soup", "ban spoons").lengths).toEqual([2, 4]);
  });

  it("refuses duplicates, which would inflate the strength, without quoting them", () => {
    expect(() => pool("ban soup", "ban spoons", "ban soup")).toThrow(/^The "line" pool has the/);
  });

  it.each(["", "Ban soup", "ban  soup", " ban soup", "ban soup ", "ban soup2", "don't", "ban\nit"])(
    "refuses %j",
    (text) => {
      expect(() => pool("ban spoons", text)).toThrow(/isn't just lowercase words/);
    },
  );

  it("refuses an empty pool", () => {
    expect(() => pool()).toThrow(/empty/);
  });

  it("can't be changed from outside", () => {
    const source = madeUpLines("ban soup", "ban spoons") as { text: string }[];
    const made = new LinePool("line", source as Line[]);
    source.push({ text: "ban soup" });
    (source[0] as { text: string }).text = "ban spoons";
    expect(made.lines.map((line) => line.text)).toEqual(["ban soup", "ban spoons"]);
    expect(() => (made.lines as Line[]).pop()).toThrow(TypeError);
    expect(() => {
      (made.lines[0] as { text: string }).text = "ban spoons";
    }).toThrow(TypeError);
  });

  it("knows whether chained lines can be told apart", () => {
    expect(pool(...FIVE_WORDS).endsAreClear).toBe(true);
    expect(pool("ban soup", "ban spoons forever").endsAreClear).toBe(true);
    expect(pool("ban soup", "ban soup forever").endsAreClear).toBe(false);
    expect(pool("ban soup", "ban soups forever").endsAreClear).toBe(true);
  });
});

describe("readLines", () => {
  const credits = {
    episodes: [
      ["S99E01", "The Wetsuit"],
      ["S99E02", "The Gnomes"],
    ],
    characters: ["Someone", "Nobody"],
  } as const;

  it("gives each line its credit", () => {
    expect(readLines([["ban soup", 1, 0, 3]], credits)).toEqual([
      { text: "ban soup", credit: { speaker: "Someone", episode: "S99E02", title: "The Gnomes" } },
    ]);
  });

  it("refuses files that don't belong together", () => {
    expect(() => readLines([["ban soup", 2, 0, 1]], credits)).toThrow(/same build/);
    expect(() => readLines([["ban soup", 0, 2, 1]], credits)).toThrow(/same build/);
  });
});
