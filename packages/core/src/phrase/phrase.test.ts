import { describe, expect, it } from "vitest";
import { FIVE_WORDS, madeUpLines, numberedLines } from "../../test/made-up-lines.ts";
import { chiSquaredZ, scripted, seeded } from "../../test/random-sources.ts";
import { RefusedError, SettingsError } from "../errors.ts";
import { type PhraseOptions, planPhrase } from "./phrase.ts";
import { LinePool } from "./pool.ts";

const SMALL = new LinePool("line", madeUpLines(...FIVE_WORDS));
/** "one" + "two three" reads the same as "one two" + "three". */
const RUN_ON = new LinePool("line", madeUpLines("one", "three", "one two", "two three"));
/** Mixed lengths that never run together, because no line starts with another. */
const CLEAR = new LinePool("line", madeUpLines("one", "two three", "three two one"));
/** As many 5-word lines as the real default pool has, so its numbers are the real ones. */
const REAL_SIZE = new LinePool("line", madeUpLines(...numberedLines(4505, 5)));

type Options = Omit<PhraseOptions, "pool"> & { pool?: LinePool };
const plan = (options: Options = {}) => planPhrase({ pool: REAL_SIZE, ...options });
const small = (options: Options = {}) => plan({ pool: SMALL, force: true, ...options });
const partOf = (kind: string, options: Options) =>
  plan(options).strength.parts.find((part) => part.kind === kind);
/** Fixed picks, after the four values that generate() uses to check the source. */
const picks = (...values: number[]) => scripted(1, 2, 3, 4, ...values);

describe("phrase mode", () => {
  it("adds two digits and a symbol to one line, and credits it", () => {
    const { passphrase, credits } = small().generate(picks(1, 4, 9, 1));
    expect(passphrase).toBe("someone alphabetized the garden gnomes 49@");
    expect(credits).toEqual([{ speaker: "Speaker 2", episode: "S99E02", title: "Title 2" }]);
  });

  it("works with the real random source", () => {
    const { passphrase } = small().generate(globalThis.crypto);
    expect(passphrase).toMatch(/^[a-z]+( [a-z]+){4} \d\d[!@#$%&*?+-]$/);
    expect(FIVE_WORDS).toContain(passphrase.slice(0, -4));
  });

  it("chains lines, with a credit for each, in order", () => {
    const { passphrase, credits } = small({ lines: 2 }).generate(picks(3, 0, 4, 9, 1));
    expect(passphrase).toBe("nobody irons a wetsuit twice my parrot only whistles opera 49@");
    expect(credits.map((credit) => credit.speaker)).toEqual(["Speaker 4", "Speaker 1"]);
  });

  it("can pick the same line twice, as independent picks must", () => {
    const { passphrase } = small({ lines: 2 }).generate(picks(3, 3, 4, 9, 1));
    expect(passphrase).toBe("nobody irons a wetsuit twice nobody irons a wetsuit twice 49@");
  });

  it("puts extras between words, and capitals on them, on request", () => {
    const { passphrase } = small({ place: "random", caps: 2 }).generate(seeded(3));
    expect(passphrase.replace(/[^A-Za-z ]/g, "").match(/[A-Z]/g)).toHaveLength(2);
    expect(passphrase.replace(/[^a-z]/gi, "").toLowerCase()).toBeOneOf(
      FIVE_WORDS.map((line) => line.replaceAll(" ", "")),
    );
  });

  it("capitalizes every word when there is no separator", () => {
    const { passphrase } = small({ separator: "" }).generate(picks(0, 4, 9, 1));
    expect(passphrase).toBe("MyParrotOnlyWhistlesOpera49@");
  });

  it("refuses a random source that does nothing", () => {
    const broken = { getRandomValues: () => undefined };
    expect(() => small().generate(broken)).toThrow(/random source looks broken/);
  });
});

describe("phrase strength", () => {
  // The worked examples in PLAN.md §5.
  it.each<[string, number, Options]>([
    ["the default", 22, {}],
    ["random spots", 29, { place: "random" }],
    ["two lines", 34, { lines: 2 }],
    ["two lines and random spots", 43, { lines: 2, place: "random" }],
    ["a bare line", 12, { digits: 0, symbols: 0, force: true }],
  ])("of %s is %i bits, rounded down", (_, bits, options) => {
    expect(Math.floor(plan(options).strength.bits)).toBe(bits);
  });

  it("describes each part for a strength breakdown", () => {
    const pool = new LinePool("famous line", madeUpLines(...FIVE_WORDS));
    const { parts } = small({ pool, lines: 2, caps: 1, place: "random" }).strength;
    expect(parts.map((part) => part.label)).toEqual([
      "2 random famous lines, each 1 of 4",
      "2 random digits, each 1 of 10",
      "1 random symbol, 1 of 10",
      "random spots for them",
      "1 random capital across 10 words",
    ]);
  });

  it("goes by the shortest line, which has the fewest spots and words", () => {
    const mixed = { pool: CLEAR, force: true, digits: 1, symbols: 0 };
    expect(partOf("spots", { ...mixed, place: "random" })?.bits).toBe(1); // around "one"
    expect(partOf("caps", { ...mixed, caps: 1 })?.bits).toBe(0);
    expect(partOf("overlap", { ...mixed, lines: 2 })).toBeUndefined();
  });

  it("takes off what lines that run together give away", () => {
    const options = { pool: RUN_ON, force: true, lines: 2 };
    expect(partOf("overlap", options)).toMatchObject({
      label: "up to 2 sets of lines can read the same",
      bits: -1,
    });
    expect(partOf("overlap", { ...options, lines: 1 })).toBeUndefined();
  });
});

/** How often each output turns up, over many draws. */
function tally(options: Options, draws: number): Map<string, number> {
  const recipe = plan(options);
  const random = seeded(815);
  const counts = new Map<string, number>();
  for (let i = 0; i < draws; i++) {
    const { passphrase } = recipe.generate(random);
    counts.set(passphrase, (counts.get(passphrase) ?? 0) + 1);
  }
  return counts;
}

describe("the strength shown is exact", () => {
  // As for words: every output turns up, and none is likelier than another.
  it.each<[string, Options]>([
    ["extras at the end", {}],
    ["random spots", { digits: 2, symbols: 0, place: "random" }],
    ["capitals", { caps: 2 }],
    ["two lines", { lines: 2 }],
    ["two lines of mixed lengths that never run together", { pool: CLEAR, lines: 2 }],
    ["no separator", { separator: "", place: "random" }],
  ])("with %s", (_, options) => {
    const all = { pool: SMALL, digits: 1, symbols: 1, symbolSet: "!#", force: true, ...options };
    const outcomes = Math.round(2 ** plan(all).strength.bits);
    const counts = tally(all, outcomes * 30);
    expect(counts.size).toBe(outcomes);
    expect(Math.abs(chiSquaredZ([...counts.values()]))).toBeLessThan(5);
  });

  // Where lengths vary, outputs aren't equally likely. The number has to be the strength
  // of the likeliest one: no more, or it would overstate, and no less, or it isn't exact.
  it.each<[string, Options]>([
    ["extras at the end", {}],
    ["random spots", { place: "random" }],
    ["two lines that run together", { lines: 2 }],
    ["two that do, and random spots", { lines: 2, place: "random" }],
    ["three that do, and a capital", { lines: 3, caps: 1 }],
  ])("for the likeliest result, with lines of several lengths and %s", (_, options) => {
    const all = { pool: RUN_ON, digits: 1, symbols: 0, force: true, ...options };
    const draws = 200_000;
    const expected = draws / 2 ** plan(all).strength.bits;
    const most = Math.max(...tally(all, draws).values());
    expect(most).toBeLessThan(expected + 5 * Math.sqrt(expected));
    expect(most).toBeGreaterThan(expected - 5 * Math.sqrt(expected));
  });
});

describe("a target strength", () => {
  const shape = (options: Options) => {
    const { lines, strength } = plan(options);
    const count = (kind: string) => {
      const label = strength.parts.find((part) => part.kind === kind)?.label ?? "0";
      return Number.parseInt(label, 10);
    };
    const spots = strength.parts.some((part) => part.kind === "spots");
    return [lines, count("digits"), count("symbols"), spots ? "random" : "end"];
  };

  it.each<[number, unknown[]]>([
    [10, [1, 2, 1, "end"]], // already there: 22.1
    [23, [1, 2, 1, "random"]], // 29.5
    [30, [1, 3, 1, "random"]], // 34.4
    [35, [1, 3, 2, "random"]], // 40.0
    [44, [1, 4, 2, "random"]], // 44.8
    [45, [2, 3, 1, "random"]], // 49.5
    [70, [3, 3, 2, "random"]], // 70.3
  ])("of %i bits changes the spots, then the extras, then the lines", (bits, expected) => {
    expect(shape({ bits })).toEqual(expected);
    expect(plan({ bits }).strength.bits).toBeGreaterThanOrEqual(bits);
  });

  it("leaves alone what was set", () => {
    expect(shape({ bits: 45, place: "end" })).toEqual([3, 2, 1, "end"]);
    expect(shape({ bits: 43, digits: 2, symbols: 1 })).toEqual([2, 2, 1, "random"]);
    // Another line is enough here, so the extras can stay at the end.
    expect(shape({ bits: 45, digits: 2, symbols: 1 })).toEqual([3, 2, 1, "end"]);
    expect(shape({ bits: 41, lines: 1 })).toEqual([1, 4, 2, "random"]);
    expect(shape({ bits: 30, digits: 0, symbols: 0, force: true })).toEqual([3, 0, 0, "end"]);
  });

  it("adds lines when there are too few words to capitalize", () => {
    expect(shape({ bits: 10, caps: 7 })[0]).toBe(2);
  });

  it("is refused like any other, when even the lowest is out of reach", () => {
    const few = new LinePool("line", madeUpLines(...numberedLines(20, 5)));
    const set = { pool: few, lines: 1, digits: 2, symbols: 1, place: "end" } as const;
    expect(() => plan({ ...set, bits: 20 })).toThrow(RefusedError);
    expect(() => plan({ ...set, bits: 21 })).toThrow(SettingsError);
    // Without those settings, random spots are enough.
    expect(shape({ pool: few, bits: 20 })).toEqual([1, 2, 1, "random"]);
  });

  it("says so when it's out of reach", () => {
    expect(() => plan({ bits: 60, lines: 1 })).toThrow(/60 bits is out of reach with these/);
    expect(() => plan({ bits: 1000 })).toThrow(SettingsError);
  });
});

describe("phrase refusals", () => {
  it("refuses a bare line, however many there are", () => {
    for (const lines of [1, 2, 8]) {
      const refuse = () => plan({ lines, digits: 0, symbols: 0 });
      expect(refuse).toThrow(RefusedError);
      expect(refuse).toThrow(/a quote, not a password/);
    }
  });

  it("allows one with force, and flags it", () => {
    const bare = { digits: 0, symbols: 0, force: true };
    expect(plan(bare)).toMatchObject({ bare: true, belowFloor: true });
    expect(plan({ ...bare, lines: 2 })).toMatchObject({ bare: true, belowFloor: false });
    expect(plan({ force: true })).toMatchObject({ bare: false, belowFloor: false });
  });

  it("refuses lines with nothing to tell the words apart, unless forced", () => {
    const together = { lines: 2, separator: "", lowercase: true };
    expect(() => plan(together)).toThrow(/nothing shows where one word ends/);
    expect(plan({ ...together, force: true })).toMatchObject({ together: true });
    expect(plan({ ...together, lowercase: false }).together).toBe(false);
  });

  it("counts lowercase lines that read the same without spaces", () => {
    const pool = new LinePool("line", madeUpLines("ban it all", "bani tall", "soup pez"));
    const { strength } = plan({ pool, separator: "", lowercase: true, force: true });
    expect(strength.parts.find(({ kind }) => kind === "overlap")).toEqual({
      kind: "overlap",
      label: "up to 2 sets of lines can read the same",
      bits: -1,
    });
  });

  it("refuses anything below 20 bits, as 256 famous lines are", () => {
    const famous = new LinePool("famous line", madeUpLines(...numberedLines(256, 4)));
    expect(() => plan({ pool: famous })).toThrow("That's only 17 bits; the minimum is 20");
    expect(plan({ pool: famous, force: true }).belowFloor).toBe(true);
  });
});

describe("phrase settings that don't make sense", () => {
  it.each<[string, Options, RegExp]>([
    ["no lines", { lines: 0 }, /Lines must be a whole number from 1 to 8/],
    ["too many lines", { lines: 9 }, /Lines must be/],
    ["half a line", { lines: 1.5, bits: 30 }, /Lines must be/],
    ["more capitals than words", { caps: 6 }, /Can't capitalize 6 of 5 words/],
    ["capitals a short line can't have", { pool: CLEAR, caps: 2 }, /Can't capitalize 2 of 1 word$/],
    ["capitals without a separator", { separator: "", caps: 1 }, /need a separator/],
    ["letters in the separator", { separator: "x" }, /separator/],
    ["a zero target", { bits: 0 }, /above 0/],
    ["a NaN target", { bits: Number.NaN }, /above 0/],
    ["negative digits", { digits: -1 }, /Digits must be/],
  ])("rejects %s", (_, options, message) => {
    expect(() => plan({ force: true, ...options })).toThrow(SettingsError);
    expect(() => plan({ force: true, ...options })).toThrow(message);
  });
});
