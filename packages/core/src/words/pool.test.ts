import { describe, expect, it } from "vitest";
import { WordPool } from "./pool.ts";

describe("WordPool", () => {
  it("counts its words", () => {
    const pool = new WordPool("test", ["pez", "babka"]);
    expect(pool.size).toBe(2);
    expect(pool.words).toEqual(["pez", "babka"]);
  });

  it("refuses duplicates, which would inflate the strength", () => {
    expect(() => new WordPool("test", ["pez", "babka", "pez"])).toThrow(/"pez" twice/);
  });

  it.each(["", "Pez", "tic tac", "t-bone", "h2o", "éclair"])("refuses %j", (word) => {
    expect(() => new WordPool("test", ["babka", word])).toThrow(/lowercase/);
  });

  it("refuses an empty pool", () => {
    expect(() => new WordPool("test", [])).toThrow(/empty/);
  });

  it("isn't affected by later changes to the source list", () => {
    const source = ["pez", "babka"];
    const pool = new WordPool("test", source);
    source.push("pez");
    expect(pool.size).toBe(2);
  });

  it("can't be changed through the list it hands out", () => {
    const pool = new WordPool("test", ["pez", "babka"]);
    const words = pool.words as string[];
    expect(() => words.push("pez")).toThrow(TypeError);
    expect(() => {
      words.length = 1;
    }).toThrow(TypeError);
    expect(pool.words).toEqual(["pez", "babka"]);
  });
});
