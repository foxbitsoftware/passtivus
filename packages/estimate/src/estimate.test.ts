import { LinePool, planPhrase, planWords } from "@passtivus/core";
import { describe, expect, it } from "vitest";
import { FIVE_WORDS, madeUpLines, numberedLines } from "../../core/test/made-up-lines.ts";
import { seeded } from "../../core/test/random-sources.ts";
import { createEstimator } from "./index.ts";

const LINES = new LinePool("line", madeUpLines(...FIVE_WORDS, ...numberedLines(4092, 5)));
const FAMOUS = new LinePool("famous line", madeUpLines("ban every spoon", "spoons are banned"));
const estimate = createEstimator({ famous: FAMOUS, pools: [LINES] });
const withoutLines = createEstimator();

const kinds = (password: string, by = estimate) => by(password).grievances.map(({ kind }) => kind);

describe("ordinary passwords", () => {
  it.each<[string, string[], number]>([
    ["password", ["common", "short"], 2],
    ["P@ssw0rd", ["common", "short"], 4],
    ["Password1!", ["common", "short"], 15],
    ["festivus", ["one-word", "short"], 11],
    ["together", ["one-word", "short"], 13],
    ["19871223", ["short", "date"], 15],
    ["aaaaaaaaaaaaaaaa", ["repeats"], 10],
    ["abcdefghijklmnop", ["sequence"], 10],
    ["zxcvfdsaqwer", ["keyboard"], 30],
  ])("rates %j low, and says why: %j", (password, expected, most) => {
    expect(kinds(password)).toEqual(expected);
    expect(estimate(password).bits).toBeLessThan(most);
  });

  it("has nothing against a long random one, and says what it could be worth", () => {
    const { bits, bitsIfRandom, grievances } = estimate("kX9#vQ2$mL7pTz4&");
    expect(grievances).toEqual([]);
    expect(bits).toBeCloseTo(16 * Math.log2(10), 0);
    expect(bitsIfRandom).toBeCloseTo(16 * Math.log2(95), 5);
  });

  it("only says that of a password that looks random", () => {
    for (const password of [
      "password",
      "my dog ate the red couch",
      "correct horse battery staple",
    ]) {
      expect(estimate(password).bitsIfRandom).toBeUndefined();
    }
  });

  it("copes with anything", () => {
    expect(estimate("").bits).toBe(0);
    expect(estimate("   ").bits).toBeLessThan(10);
    expect(estimate("日本語パスワード").bits).toBeGreaterThan(20);
    expect(estimate("пароль на каждый день").bits).toBeGreaterThan(20);
    expect(estimate("👑🥨👑🥨").bits).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(estimate("abc def ".repeat(10_000)).bits)).toBe(true);
  });
});

describe("words and sentences", () => {
  it("rates random words as picks from a word list, not as letters", () => {
    for (const password of ["correct horse battery staple", "CorrectHorseBatteryStaple"]) {
      expect(estimate(password).bits).toBeLessThan(4 * Math.log2(7776));
      expect(estimate(password).bits).toBeGreaterThan(35);
      expect(kinds(password)).toEqual([]);
    }
  });

  it.each([
    "my dog ate the red couch",
    "My dog ate the red couch!",
    "MyDogAteTheRedCouch",
    "mydogatetheredcouch",
    "my-dog-ate-the-red-couch",
    "my d0g ate the red c0uch",
    "i dont know what youre doing tomorrow",
  ])("takes %j for a sentence, which could be a quote", (password) => {
    expect(kinds(password)).toContain("sentence");
    expect(estimate(password).bits).toBeLessThan(32);
  });

  it("counts what was added to a sentence", () => {
    const plain = estimate("my dog ate the red couch").bits;
    const added = estimate("my dog ate the red couch 47!").bits - plain;
    expect(added).toBeGreaterThan(6);
    expect(added).toBeLessThanOrEqual(3 * Math.log2(10));
  });
});

describe("lines from the show", () => {
  it.each([
    "nobody irons a wetsuit twice",
    "Nobody irons a wetsuit twice",
    "nobodyironsawetsuittwice",
    "NobodyIronsAWetsuitTwice",
    "nobody-irons-a-wetsuit-twice",
    "nobody ir0ns a wetsu1t twice",
  ])("are worth one pick from the pool, even as %j", (password) => {
    expect(estimate(password).bits).toBe(12); // 4,096 lines
    expect(kinds(password)).toEqual(["line"]);
  });

  it("are worth even less when famous", () => {
    expect(estimate("ban every spoon").bits).toBe(1); // 2 lines
    expect(kinds("ban every spoon 47!")).toEqual(["famous-line"]);
  });

  it("are found among other letters, but short ones only as whole words", () => {
    expect(kinds("xxnobodyironsawetsuittwicexx")).toEqual(["line"]);
    expect(estimate("xxnobodyironsawetsuittwicexx").bits).toBeCloseTo(12 + 4 * Math.log2(10), 5);
    const tiny = createEstimator({
      famous: FAMOUS,
      pools: [new LinePool("line", madeUpLines("ban it", "ban me"))],
    });
    expect(kinds("ban it 47!", tiny)).toContain("line");
    expect(tiny("ban it ban me").bits).toBe(2);
    expect(kinds("urban items 47!", tiny)).not.toContain("line");
  });

  it("are only sentences to an estimator without them", () => {
    expect(kinds("someone alphabetized the garden gnomes", withoutLines)).not.toContain("line");
    expect(kinds("my parrot is out of the opera", withoutLines)).toEqual(["sentence"]);
  });
});

describe("what Passtivus makes", () => {
  // The generator knows the real strength. An estimate can fall short of it, but never pass it.
  it.each([
    [{}],
    [{ place: "random" }],
    [{ separator: "" }],
    [{ separator: "", place: "random" }],
    [{ separator: "-", caps: 2 }],
    [{ separator: "-", place: "random", digits: 3 }],
    [{ lines: 2 }],
  ] as const)("is never overrated: phrases with %j", (options) => {
    const recipe = planPhrase({ pool: LINES, ...options });
    const random = seeded(47);
    for (let i = 0; i < 100; i++) {
      const { bits, grievances } = estimate(recipe.generate(random).passphrase);
      expect(bits).toBeLessThanOrEqual(recipe.strength.bits + 0.01);
      expect(grievances.map(({ kind }) => kind)).toContain("line");
    }
  });

  it.each([
    [{}],
    [{ separator: "" }],
    [{ digits: 2, symbols: 1, place: "random" }],
    [{ canon: 3 }],
  ] as const)("is never overrated: words with %j", (options) => {
    const recipe = planWords(options);
    const random = seeded(47);
    const estimates = Array.from({ length: 100 }, () => estimate(recipe.generate(random)).bits);
    expect(Math.max(...estimates)).toBeLessThanOrEqual(recipe.strength.bits + 0.01);
    // It can fall short, by not counting random spots, or by counting a word as canon when
    // it came from the bigger list. But not by much.
    const typical = estimates.sort((a, b) => a - b)[50];
    expect(typical).toBeGreaterThan(recipe.strength.bits * 0.85);
  });
});

it("never quotes the password", () => {
  for (const password of ["letmein", "festivus", "nobody irons a wetsuit twice", "19871223"]) {
    for (const { text } of estimate(password).grievances) expect(text).not.toContain(password);
  }
});
