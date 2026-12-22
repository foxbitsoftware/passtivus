import {
  CANON,
  CHARACTER_WORDS,
  LinePool,
  type PhraseOptions,
  planPhrase,
  planWords,
  SCRIPT,
  WordPool,
  type WordsOptions,
  waysToRead,
} from "@passtivus/core";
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

  it("doesn't say that of a line or a sentence, however little zxcvbn makes of them", () => {
    for (const password of [
      "to be or not to be",
      "abca zz zz zz zz 47!",
      "nobody irons a wetsuit twice 49@",
      "xxnobodyironsawetsuittwicexx",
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

  it("splits words that only the show has, short ones too", () => {
    for (const password of ["soup'pez'marble", "SoupPezMarble"]) {
      expect(estimate(password).bits).toBeLessThanOrEqual(3 * 12);
      expect(estimate(password).bits).toBeCloseTo(estimate("soup pez marble").bits, 5);
    }
  });

  it("takes something off when nothing shows where the words end", () => {
    const apart = estimate("soup pez marble").bits;
    expect(estimate("souppezmarble").bits).toBeCloseTo(apart - 2 * Math.log2(3), 5);
  });

  it("finds a character's words behind a canon word, however long", () => {
    const { words } = CHARACTER_WORDS.get("Newman") as WordPool;
    const long = CANON.words.find((word) => word.length === 12);
    const made = [long, words[5], words[100], words[200], words[300]].join("");
    const most = 9 + 4 * Math.log2(553) - 4 * Math.log2(3);
    expect(estimate(made).bits).toBeLessThanOrEqual(most + 0.01);
  });

  it("knows a list of the person's own", () => {
    const own = new WordPool("imported", ["zorp", "quux", "blarg", "wibblet"]);
    const by = createEstimator(undefined, own);
    expect(by("zorp-blarg-quux-zorp").bits).toBe(4 * 2);
    expect(by("ZorpBlargQuuxZorp").bits).toBe(4 * 2);
    expect(estimate("zorp-blarg-quux-zorp").bits).toBeGreaterThan(20);
  });

  it.each([
    ["hello-world", "hello world"],
    ["hello_*world", "hello world"],
    ["festivus-473#", "festivus 473#"],
    ["473-festivus", "473 festivus"],
    ["soup1pez1marble149@", "soup pez marble 49@"],
    ["soup_*4_*pez_*marble_*#", "soup 4 pez marble #"],
    ["4--soup--pez--9#--marble", "4 soup pez 9# marble"],
  ])("counts the separator in %j for nothing", (password, spaced) => {
    expect(estimate(password).bits).toBeCloseTo(estimate(spaced).bits, 5);
  });

  it("counts symbols and digits that aren't separators", () => {
    const plain = estimate("soup pez marble").bits;
    expect(estimate("soup pez-marble").bits).toBeGreaterThan(plain + 3);
    expect(estimate("soup2pez#marble").bits).toBeGreaterThan(plain + 6);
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
    "nobody !rons 4 wetsu!t tw!ce",
    "no8ody irons @ we+suit +wice",
  ])("are worth one pick from the pool, even as %j", (password) => {
    expect(estimate(password).bits).toBe(12); // 4,096 lines
    expect(kinds(password)).toEqual(["line"]);
  });

  it("are recognized with a 1 for an l, an i, or both", () => {
    for (const password of [
      "my parrot on1y whist1es opera",
      "my parrot only wh1stles opera",
      "my parrot on1y wh1st1es opera",
      "someone a1phabetized the 9arden 9nomes",
    ]) {
      expect(kinds(password)).toEqual(["line"]);
      expect(estimate(password).bits).toBe(12);
    }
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
  /** Words without repeats lose this little, and nothing shows that they can't repeat. */
  const MARGIN = 0.01;
  const PAIRS = new LinePool("line", madeUpLines(...numberedLines(4096, 2)));

  // The generator knows the real strength. An estimate can fall short of it, but never pass it.
  it.each<[Partial<PhraseOptions>]>([
    [{}],
    [{ place: "random" }],
    [{ separator: "" }],
    [{ separator: "", place: "random" }],
    [{ separator: "-", caps: 2 }],
    [{ separator: "-", place: "random", digits: 3 }],
    [{ lines: 2 }],
    [{ separator: "1" }],
    [{ separator: "47", place: "random" }],
    [{ separator: "_*", place: "random" }],
    [{ pool: PAIRS, separator: "-" }],
    [{ pool: PAIRS, separator: "1" }],
    [{ pool: PAIRS, separator: "_*", place: "random" }],
  ])("is never overrated: phrases with %j", (options) => {
    const recipe = planPhrase({ pool: LINES, ...options });
    const by = createEstimator({ famous: FAMOUS, pools: [LINES, PAIRS] });
    const random = seeded(47);
    for (let i = 0; i < 100; i++) {
      const { bits, grievances } = by(recipe.generate(random).passphrase);
      expect(bits).toBeLessThanOrEqual(recipe.strength.bits + MARGIN);
      expect(grievances.map(({ kind }) => kind)).toContain("line");
    }
  });

  it.each<[WordsOptions]>([
    [{}],
    [{ separator: "" }],
    [{ digits: 2, symbols: 1, place: "random" }],
    [{ canon: 3 }],
    [{ words: 2 }],
    [{ words: 2, digits: 2 }],
    [{ words: 1, digits: 3, symbols: 1 }],
    [{ separator: "1" }],
    [{ separator: "!" }],
    [{ separator: "_*" }],
    [{ separator: "'" }],
    [{ noRepeats: true }],
    [{ digits: 1 }],
    [{ symbols: 1 }],
    [{ separator: "", lowercase: true, force: true }],
    [{ separator: "", lowercase: true, digits: 2, symbols: 1, force: true }],
    [{ separator: "", lowercase: true, digits: 2, place: "random", force: true }],
    ...["Jerry", "Kramer", "Newman", "Estelle"].map((name): [WordsOptions] => [
      { pool: CHARACTER_WORDS.get(name) },
    ]),
    [{ pool: CHARACTER_WORDS.get("Kramer"), canon: 2, separator: "" }],
    [{ pool: CHARACTER_WORDS.get("Elaine"), separator: "", lowercase: true, force: true }],
    [{ pool: CHARACTER_WORDS.get("Newman"), digits: 2, place: "random", separator: "1" }],
  ])("is never overrated: words with %j", (options) => {
    const recipe = planWords(options);
    const random = seeded(47);
    const estimates = Array.from({ length: 100 }, () => estimate(recipe.generate(random)).bits);
    expect(Math.max(...estimates)).toBeLessThanOrEqual(recipe.strength.bits + MARGIN);
    // It can fall short, by not counting random spots, or by counting a word as canon when
    // it came from the bigger list. But not by much.
    const typical = estimates.sort((a, b) => a - b)[50];
    expect(typical).toBeGreaterThan(recipe.strength.bits * 0.85);
  });

  describe("from a list of the person's own", () => {
    /** 2,000 words that no dictionary has, such as "zbabeq". */
    const STRANGE = new WordPool("imported", strangeWords(2000));
    /** Many of these start with others, so there are more ways to read them run together. */
    const CHAINS = new WordPool(
      "imported",
      new Set([
        ...strangeWords(300).flatMap((word) => [word, `${word}ko`, `${word}kona`, `${word}konavi`]),
        ...["ko", "kona", "konavi", "na", "navi", "vi"],
      ]),
    );

    it.each<[WordsOptions]>([
      [{}],
      [{ words: 2 }],
      [{ words: 2, separator: "_*" }],
      [{ words: 2, separator: "1" }],
      [{ words: 2, separator: " " }],
      [{ words: 2, separator: "" }],
      [{ words: 2, digits: 2, symbols: 1 }],
      [{ words: 3, digits: 2, place: "random" }],
      [{ words: 1, digits: 3, symbols: 1 }],
      [{ words: 2, canon: 1, force: true }],
      [{ separator: "", lowercase: true, force: true }],
      [{ pool: CHAINS }],
      [{ pool: CHAINS, words: 6, separator: "", lowercase: true, force: true }],
      [{ pool: CHAINS, words: 6, canon: 1, separator: "", lowercase: true, force: true }],
    ])("is never overrated: %j", (options) => {
      const recipe = planWords({ pool: STRANGE, ...options });
      const by = createEstimator(undefined, options.pool ?? STRANGE);
      const random = seeded(47);
      const estimates = Array.from({ length: 100 }, () => by(recipe.generate(random)).bits);
      expect(Math.max(...estimates)).toBeLessThanOrEqual(recipe.strength.bits + MARGIN);
    });

    it("has a case where more readings cost more than the show's own words do", () => {
      expect(waysToRead(CHAINS.words, 2)).toBeGreaterThan(waysToRead(SCRIPT.words, 2));
    });
  });
});

function strangeWords(count: number): string[] {
  const [consonants, vowels] = [[..."bcdfghjklmnpqrstvwxz"], [..."aeiou"]];
  const syllables = consonants.flatMap((first) => vowels.map((second) => first + second));
  return syllables
    .flatMap((first) => syllables.map((second) => `z${first}${second}q`))
    .slice(0, count);
}

it("never quotes the password", () => {
  for (const password of ["letmein", "festivus", "nobody irons a wetsuit twice", "19871223"]) {
    for (const { text } of estimate(password).grievances) expect(text).not.toContain(password);
  }
});
