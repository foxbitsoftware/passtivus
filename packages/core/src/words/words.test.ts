import { describe, expect, it } from "vitest";
import { chiSquaredZ, scripted, seeded } from "../../test/random-sources.ts";
import { RefusedError, SettingsError } from "../errors.ts";
import { CANON } from "./canon.ts";
import { WordPool } from "./pool.ts";
import { SCRIPT } from "./script.ts";
import { planWords, type WordsOptions } from "./words.ts";

const TRICKY = new WordPool("tricky", ["pen", "dant", "pendant"]);
/** Fixed picks, after the four values that generate() uses to check the source. */
const picks = (...values: number[]) => scripted(1, 2, 3, 4, ...values);
const kinds = (options: WordsOptions) => planWords(options).strength.parts.map((p) => p.kind);

describe("words mode", () => {
  it("defaults to at least 70 bits: 6 script words", () => {
    const recipe = planWords();
    expect(recipe.words).toBe(6);
    expect(recipe.strength.bits).toBe(72);
    expect(recipe.belowFloor).toBe(false);
  });

  it("makes dash-separated script words with the real random source", () => {
    const words = planWords().generate(globalThis.crypto).split("-");
    expect(words).toHaveLength(6);
    expect(words.every((word) => SCRIPT.words.includes(word))).toBe(true);
  });

  it("puts the canon words first, and adds words to make up for them", () => {
    const recipe = planWords({ canon: 3 });
    expect(recipe.words).toBe(7); // 3 × 9 + 4 × 12 = 75; six words would be 63
    expect(recipe.strength.bits).toBe(75);
    const picks = [...Array(50)].map(() => recipe.generate(globalThis.crypto).split("-"));
    const canon = picks.flatMap((words) => words.slice(0, 3));
    const others = picks.flatMap((words) => words.slice(3));
    expect(canon.every((word) => CANON.words.includes(word))).toBe(true);
    expect(others.every((word) => SCRIPT.words.includes(word))).toBe(true);
    expect(others.some((word) => !CANON.words.includes(word))).toBe(true);
  });

  it("can use canon words only", () => {
    const recipe = planWords({ canon: 8 });
    expect(recipe.words).toBe(8);
    expect(recipe.strength.parts).toEqual([
      { kind: "canon", label: "8 random canon words, each 1 of 512", bits: 72 },
    ]);
  });

  it("picks each word by its own index, repeats included", () => {
    const recipe = planWords({ pool: TRICKY, words: 3, force: true });
    expect(recipe.generate(picks(2, 0, 2))).toBe("pendant-pen-pendant");
  });

  it("refuses a random source that does nothing", () => {
    const broken = { getRandomValues: (array: Uint32Array) => new Uint32Array(array.length) };
    expect(() => planWords().generate(broken)).toThrow(/random source looks broken/);
  });

  it("uses as few words as reach the target, counting the extras", () => {
    expect(planWords({ bits: 72 }).words).toBe(6);
    expect(planWords({ bits: 72.1 }).words).toBe(7);
    expect(planWords({ bits: 69, digits: 2, symbols: 1 }).words).toBe(5); // 60 + 9.97
    expect(planWords({ bits: 40, caps: 6 }).words).toBe(6);
  });

  it("lets an exact word count override the target", () => {
    const recipe = planWords({ words: 4, bits: 200 });
    expect(recipe.words).toBe(4);
    expect(recipe.strength.bits).toBe(48);
  });

  it("lists only the parts that add a choice", () => {
    expect(kinds({})).toEqual(["words"]);
    expect(kinds({ digits: 1, symbols: 1 })).toEqual(["words", "digits", "symbols"]);
    expect(kinds({ digits: 1, symbols: 1, caps: 1, place: "random" })).toEqual([
      "words",
      "digits",
      "symbols",
      "spots",
      "caps",
    ]);
    expect(kinds({ place: "random" })).toEqual(["words"]);
    expect(kinds({ canon: 1 })).toEqual(["canon", "words"]);
  });

  it("describes each part for a strength breakdown", () => {
    const options = { words: 6, canon: 1, digits: 2, symbols: 1, caps: 1 };
    const { parts } = planWords(options).strength;
    expect(parts.map((p) => p.label)).toEqual([
      "1 random canon word, 1 of 512",
      "5 random words, each 1 of 4,096",
      "2 random digits, each 1 of 10",
      "1 random symbol, 1 of 10",
      "1 random capital across 6 words",
    ]);
  });

  it("counts layouts that look the same only once", () => {
    const spots = planWords({ words: 5, digits: 2, symbols: 1, place: "random" }).strength.parts;
    // 3 orders of digit/digit/symbol × C(8, 3) ways to spread them, not 6 × 6 × 6.
    expect(spots.find((p) => p.kind === "spots")?.bits).toBeCloseTo(Math.log2(168), 10);
  });
});

describe("the strength shown is exact", () => {
  // Generate until every possible output has turned up. If two different picks
  // could give the same string, or some output were likelier, the count or the
  // spread would be off.
  const cases: [string, WordsOptions][] = [
    ["extras at the end", { digits: 1, symbols: 2, symbolSet: "!#" }],
    ["random spots", { digits: 2, place: "random" }],
    ["everything at once", { digits: 1, symbols: 1, symbolSet: "!#", caps: 1, place: "random" }],
    ["symbols that match the separator", { symbols: 2, symbolSet: "-+", place: "random" }],
    ["a digit as separator", { separator: "1", digits: 1, place: "random" }],
    ["a space", { separator: " ", digits: 1, caps: 2, place: "random" }],
    // "pendant" is on both lists, so the canon word has to stay in its place.
    ["a canon word", { canon: 1 }],
    ["all lowercase", { lowercase: true, digits: 1, place: "random" }],
    ["no repeats", { noRepeats: true, digits: 1 }],
    ["no repeats, and as many words as there are", { noRepeats: true, words: 3 }],
    ["no separator", { separator: "", digits: 1, symbols: 1, symbolSet: "!#", place: "random" }],
  ];

  it.each(cases)("with %s", (_, options) => {
    const recipe = planWords({ pool: TRICKY, words: 2, force: true, ...options });
    const outcomes = Math.round(2 ** recipe.strength.bits);
    const random = seeded(815);
    const counts = new Map<string, number>();
    for (let i = 0; i < outcomes * 30; i++) {
      const passphrase = recipe.generate(random);
      counts.set(passphrase, (counts.get(passphrase) ?? 0) + 1);
    }
    expect(counts.size).toBe(outcomes);
    expect(Math.abs(chiSquaredZ([...counts.values()]))).toBeLessThan(5);
  });
});

describe("the strength shown is that of the likeliest result", () => {
  /** How likely each result is, from every combination of picks. All `values` are equally likely. */
  function chances(options: WordsOptions, ...values: number[]): Map<string, number> {
    const recipe = planWords({ pool: TRICKY, force: true, ...options });
    let all: number[][] = [[]];
    for (const size of values) {
      all = all.flatMap((start) => Array.from({ length: size }, (_, i) => [...start, i]));
    }
    const chance = new Map<string, number>();
    for (const values of all) {
      const passphrase = recipe.generate(picks(...values));
      chance.set(passphrase, (chance.get(passphrase) ?? 0) + 1 / all.length);
    }
    return chance;
  }
  const likeliest = (chance: Map<string, number>) => -Math.log2(Math.max(...chance.values()));

  it("when canon words can use up some of the others", () => {
    // After "pendant" there are two words left, after any other canon word three.
    const options = { canon: 1, words: 2, noRepeats: true };
    const chance = chances(options, 512, 6); // 6 goes evenly into both
    expect(chance.has("pendant-pendant")).toBe(false);
    expect(chance.size).toBe(511 * 3 + 2);
    expect(planWords({ pool: TRICKY, force: true, ...options }).strength.bits).toBe(9 + 1);
    expect(likeliest(chance)).toBeCloseTo(9 + 1, 10);
  });

  it.each([3, 4])("or lower, for %i lowercase words with no separator", (words) => {
    const options = { words, separator: "", lowercase: true };
    const { strength, together } = planWords({ pool: TRICKY, force: true, ...options });
    const chance = chances(options, ...Array(words).fill(3));
    expect(together).toBe(true);
    expect(chance.size).toBeLessThan(3 ** words); // some do read the same
    expect(strength.bits).toBeLessThanOrEqual(likeliest(chance));
    expect(strength.bits).toBeGreaterThan(0);
  });
});

describe("no repeats", () => {
  it("costs next to nothing, but never rounds up", () => {
    const { words, strength } = planWords({ noRepeats: true });
    expect(words).toBe(6);
    expect(strength.bits).toBeLessThan(72);
    expect(strength.bits).toBeCloseTo(72, 1);
    expect(strength.parts.map(({ label }) => label)).toEqual([
      "6 random words from 4,096, no repeats",
    ]);
  });

  it("can use every word there is, but not more", () => {
    const all = planWords({ pool: TRICKY, words: 3, noRepeats: true, force: true });
    const made = all.generate(globalThis.crypto).split("-").sort();
    expect(made).toEqual(["dant", "pen", "pendant"]);
    expect(() => planWords({ pool: TRICKY, words: 4, noRepeats: true, force: true })).toThrow(
      "There are only 3 different words, so 4 can't all differ",
    );
    expect(() => planWords({ pool: TRICKY, noRepeats: true })).toThrow(
      "70 bits is out of reach, even with 3 words",
    );
  });
});

describe("output format", () => {
  const all = { pool: TRICKY, words: 2, digits: 2, symbols: 1, force: true } as const;

  it("puts digits, then symbols, at the end by default", () => {
    expect(planWords(all).generate(picks(0, 1, 4, 9, 1))).toBe("pen-dant-49@");
  });

  it("puts them anywhere around the words on request", () => {
    // digit slots {0, 1} of 3; places {0, 2, 4} of 5 → before, between and after.
    const random = picks(0, 1, /* slots */ 0, 0, /* places */ 0, 1, 2, /* picks */ 4, 9, 1);
    expect(planWords({ ...all, place: "random" }).generate(random)).toBe("4-pen-9-dant-@");
  });

  it("capitalizes every word when there is no separator", () => {
    const text = planWords({ separator: "" }).generate(globalThis.crypto);
    expect(text).toMatch(/^([A-Z][a-z]{2,8}){6}$/);
  });

  it("has no capitals at all on request", () => {
    const options = { separator: "", lowercase: true, force: true };
    expect(planWords(options).generate(globalThis.crypto)).toMatch(/^[a-z]+$/);
  });

  it("capitalizes exactly the requested number of words", () => {
    const text = planWords({ caps: 3 }).generate(globalThis.crypto);
    expect(text.split("-").filter((word) => /^[A-Z][a-z]+$/.test(word))).toHaveLength(3);
  });
});

describe("refusals", () => {
  it("refuses anything below 20 bits and says how strong it was", () => {
    const refuse = () => planWords({ words: 2, canon: 2 });
    expect(refuse).toThrow(RefusedError);
    expect(refuse).toThrow("That's only 18 bits; the minimum is 20");
    try {
      refuse();
    } catch (error) {
      expect((error as RefusedError).strength.bits).toBe(18);
    }
  });

  it("allows it with force, and flags it", () => {
    const recipe = planWords({ words: 1, force: true });
    expect(recipe.belowFloor).toBe(true);
    expect(recipe.strength.bits).toBe(12);
  });

  it("doesn't flag force when it wasn't needed", () => {
    expect(planWords({ force: true })).toMatchObject({ belowFloor: false, together: false });
  });

  it("refuses words with nothing to tell them apart, however strong", () => {
    const refuse = () => planWords({ words: 20, separator: "", lowercase: true });
    expect(refuse).toThrow(RefusedError);
    expect(refuse).toThrow(/nothing shows where one word ends/);
    expect(planWords({ separator: "", force: true }).together).toBe(false); // capitals show it
    expect(planWords({ lowercase: true }).together).toBe(false); // so do separators
  });
});

describe("settings that don't make sense", () => {
  it.each<[string, WordsOptions, RegExp]>([
    ["no words", { words: 0 }, /Words must be a whole number from 1 to 64/],
    ["half a word", { words: 2.5 }, /Words must be/],
    ["negative digits", { digits: -1 }, /Digits must be/],
    ["NaN symbols", { symbols: Number.NaN }, /Symbols must be/],
    ["too many extras", { digits: 65 }, /Digits must be/],
    ["more capitals than words", { words: 3, caps: 4 }, /Can't capitalize 4 of 3 words/],
    ["more canon words than words", { words: 3, canon: 4 }, /Can't pick 4 canon words/],
    ["half a canon word", { canon: 0.5 }, /Canon words must be a whole number from 0 to 64/],
    ["capitals without a separator", { separator: "", caps: 1 }, /need a separator/],
    ["capitals in all lowercase", { lowercase: true, caps: 1 }, /can't be all lowercase/],
    ["a zero target", { bits: 0 }, /above 0/],
    ["a NaN target", { bits: Number.NaN }, /above 0/],
    ["an unreachable target", { bits: 1000 }, /out of reach/],
    ["letters in the separator", { separator: "x" }, /separator/],
    ["accented letters in the separator", { separator: "é" }, /separator/],
    ["a newline in the separator", { separator: "\n" }, /separator/],
    ["letters in the symbol set", { symbolSet: "!a" }, /symbol set/],
    ["digits in the symbol set", { symbolSet: "!1" }, /symbol set/],
    ["a space in the symbol set", { symbolSet: "! " }, /symbol set/],
    ["an empty symbol set", { symbolSet: "" }, /symbol set/],
    ["a repeated symbol", { symbolSet: "!!" }, /more than once/],
    ["an unknown place", { place: "middle" as "end" }, /Place must be/],
  ])("rejects %s", (_, options, message) => {
    expect(() => planWords(options)).toThrow(SettingsError);
    expect(() => planWords(options)).toThrow(message);
  });
});
