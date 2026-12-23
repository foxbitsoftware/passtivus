import { createHash } from "node:crypto";
import {
  CANON,
  CHARACTER_WORDS,
  EGGS,
  type EggEvent,
  type LineFile,
  LinePool,
  type Phrase,
  type PhraseOptions,
  planPhrase,
  planWords,
  readLines,
  SCRIPT,
  WordPool,
  type WordsOptions,
} from "@passtivus/core";
import { describe, expect, it } from "vitest";
import { seeded } from "../../core/test/random-sources.ts";
import { CREDITS, fakeHost, fakeLineFile, fakeShelf, marked } from "../test/fake-host.ts";
import { LookupError } from "./breaches.ts";
import { EXIT, run } from "./cli.ts";
import { ClipboardError } from "./clipboard.ts";
import type { Host } from "./host.ts";
import { EDITION } from "./library/edition.ts";
import { MORE_THAN_ALL, NoLinesError } from "./lines.ts";
import { hasRoomToDraw, rowsOf } from "./look.ts";
import { OPTIONS } from "./options.ts";
import { CancelledError } from "./password.ts";

async function capture(argv: string[], overrides: Partial<Host> = {}) {
  const { host, seen } = fakeHost(overrides);
  const code = await run(argv, host);
  return { code, ...seen };
}

const words = (argv: string[] = [], overrides: Partial<Host> = {}) =>
  capture(["words", ...argv], overrides);
const piped = { interactive: false } as const;

/** What core makes with the same settings and the same random source. */
function expectedWords(options: WordsOptions = {}, count = 1): string {
  const recipe = planWords(options);
  const random = seeded(7);
  return Array.from({ length: count }, () => `${recipe.generate(random)}\n`).join("");
}

const pool = (noun: string, ...files: string[]) =>
  new LinePool(
    noun,
    files.flatMap((name) => readLines(fakeLineFile(name) as LineFile, CREDITS)),
  );
const FIVES = pool("line", "5");

function expectedPhrases(options: Partial<PhraseOptions> = {}, count = 1): Phrase[] {
  const recipe = planPhrase({ pool: FIVES, ...options });
  const random = seeded(7);
  return Array.from({ length: count }, () => recipe.generate(random));
}
const expectedPhrase = (options: Partial<PhraseOptions> = {}) =>
  `${expectedPhrases(options)[0]?.passphrase}\n`;

/** The options that have a name from the show, which is their main one. */
const PLAIN = ["mask", "explain", "lowercase", "no-repeats", "breach-check"];

describe("phrase", () => {
  it("is the default: a line, its credit, its strength, and what that's good for", async () => {
    const result = await capture([]);
    const [{ passphrase, credits }] = expectedPhrases() as [Phrase];
    const [credit] = credits;
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toBe(`${passphrase}\n`);
    expect(passphrase).toMatch(/^[a-z]+( zz){4} \d\d[^\w\s]$/);
    expect(result.stderr).toContain(
      `\n  — ${credit?.speaker}, "${credit?.title}" (${credit?.episode})\n\n`,
    );
    expect(result.stderr).toContain(
      "\n\n  █████ ▌░░░░ ░░░░░ ░░░░░ ░░░░░  22 bits · Shrinkage (weak)\n\n" +
        "  Good for everyday logins.\n" +
        "  That's against someone who knows it's from the show. Others face more work.\n\n" +
        "  For a password manager or disk encryption, use: passtivus big-salad\n\n",
    );
  });

  it("answers to its name as well", async () => {
    expect(await capture(["phrase"])).toEqual(await capture([]));
  });

  it.each<[string[], Partial<PhraseOptions>]>([
    [["--lines", "2"], { lines: 2 }],
    [["--length", "7"], { pool: pool("line", "7") }],
    [["--length", "4-6"], { pool: pool("line", "4", "5", "6") }],
    [["--length", "12-12"], { pool: pool("line", "12") }],
    [["--famous", "--force"], { pool: pool("famous line", "famous"), force: true }],
    [["--digits", "4"], { digits: 4 }],
    [["--digits", "0", "--symbols", "4"], { digits: 0, symbols: 4 }],
    [["--symbol-set", "#!?"], { symbolSet: "#!?" }],
    [["--place", "random"], { place: "random" }],
    [["--caps", "2"], { caps: 2 }],
    [["--sep", "-"], { separator: "-" }],
    [["--sep", ""], { separator: "" }],
    [["--bits", "40"], { bits: 40 }],
    [["--bits", "40", "--place", "end"], { bits: 40, place: "end" }],
    [["--digits", "0", "--symbols", "0", "--force"], { digits: 0, symbols: 0, force: true }],
  ])("passes %j to the generator", async (argv, options) => {
    const result = await capture(argv);
    expect(result.stdout).toBe(expectedPhrase(options));
    expect(result.code).toBe(EXIT.ok);
  });

  it("prints each phrase with its own credits, one for each line", async () => {
    const made = expectedPhrases({ lines: 2 }, 3);
    let screen = "";
    const write = (text: string) => {
      screen += text;
    };
    await capture(["--lines", "2", "-n", "3"], { stdout: write, stderr: write });
    for (const { passphrase, credits } of made) {
      const lines = credits.map((c) => `  — ${c.speaker}, "${c.title}" (${c.episode})`);
      expect(screen).toContain(`\n\n${[passphrase, ...lines].join("\n")}\n\n`);
    }
    expect(screen).toContain("34 bits each");
  });

  it("prints only the phrase when piped", async () => {
    expect(await capture([], piped)).toEqual({
      code: EXIT.ok,
      stdout: expectedPhrase(),
      stderr: "",
      copied: [],
    });
  });

  it("leaves out the credit when copying, since it gives most of a line away", async () => {
    const result = await capture(["--copy"]);
    expect(result.copied).toEqual([expectedPhrase().trim()]);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Copied it to the clipboard");
    expect(result.stderr).not.toMatch(/S99E0|body/);
  });

  it("includes the credits in JSON", async () => {
    const result = await capture(["--json", "--lines", "2"]);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      mode: "phrase",
      bits: 34,
      tier: "weak",
      belowFloor: false,
      parts: [
        { kind: "lines", label: "2 random lines, each 1 of 4,504", bits: 24.2 },
        { kind: "digits", label: "2 random digits, each 1 of 10", bits: 6.6 },
        { kind: "symbols", label: "1 random symbol, 1 of 10", bits: 3.3 },
      ],
      results: expectedPhrases({ lines: 2 }),
    });
  });

  it("explains what lines of several lengths cost, rounded against us", async () => {
    const { stderr } = await capture(["--lines", "2", "--length", "4-6", "--explain"]);
    expect(stderr).toMatch(/^ {2}27\.4 bits {2}█+ +2 random lines, each 1 of 13,512$/m);
    expect(stderr).toMatch(/^ {2}-1\.6 bits +█ +up to 3 sets of lines can read the same$/m);
  });

  it("only reads the files it needs", async () => {
    const names: string[] = [];
    const read = (name: string) => {
      names.push(name);
      return fakeLineFile(name);
    };
    await capture([], { shelf: fakeShelf(read) });
    await capture(["--famous", "--force"], { shelf: fakeShelf(read) });
    await words([], { shelf: fakeShelf(read) });
    expect(names).toEqual(["credits", "5", "credits", "famous"]);
  });

  it("drops the advice once it's strong enough for anything", async () => {
    const { stderr } = await capture(["--bits", "60"]);
    expect(stderr).toContain("Spongeworthy (strong)\n\n  Good for a password manager too.\n");
    expect(stderr).not.toContain("use: passtivus big-salad");
  });

  it("is refused when bare, unless forced", async () => {
    const bare = ["--lines", "2", "--digits", "0", "--symbols", "0"];
    const refused = await capture(bare);
    expect(refused).toMatchObject({ code: EXIT.refused, stdout: "" });
    expect(refused.stderr).toContain(
      "a quote, not a password. Use at least one digit or symbol, or --force to get it anyway.",
    );
    const forced = await capture([...bare, "--force"], piped);
    expect(forced.stderr).toBe(
      "Warning: nothing random was added, so this is a quote, not a password.\n",
    );
  });

  it("is never called good for anything when bare", async () => {
    for (const lines of ["2", "5"]) {
      const bare = ["--lines", lines, "--digits", "0", "--symbols", "0", "--force"];
      const { stderr } = await capture(bare);
      expect(stderr).toContain("so this is a quote, not a password.");
      expect(stderr).not.toMatch(/good for/i);
    }
  });

  it("says how to get the lines, whatever needs them and wherever the output goes", async () => {
    const shelf = fakeShelf(() => {
      throw new NoLinesError();
    });
    const phrases = [[], ["regift"], ["--famous"], ["--character", "Kramer"], ["-i"], ["--json"]];
    for (const argv of phrases) {
      const { code, stdout, stderr } = await capture(argv, { shelf });
      expect({ code, stdout, stderr }, argv.join(" ")).toEqual({
        code: EXIT.error,
        stdout: "",
        stderr:
          "passtivus: the lines from the show aren't here yet.\n" +
          "To get them: passtivus library-card\n" +
          "Random words don't need them: passtivus big-salad\n",
      });
    }
    // In a pipe too: a script must not get random words when it asked for a phrase.
    expect(await capture([], { shelf, ...piped })).toMatchObject({ code: EXIT.error, stdout: "" });
    expect((await capture([], { shelf, style: marked })).stderr).toContain(
      "\nTo get them: <cyan>passtivus library-card</cyan>\n",
    );
    expect((await words([], { shelf })).code).toBe(EXIT.ok);
    expect((await words(["--character", "Kramer"], { shelf })).code).toBe(EXIT.ok);
  });
});

describe("--character", () => {
  /** Lines that one character says, out of all the ones of these lengths. */
  const said = (speaker: string, noun: string, ...files: string[]) =>
    new LinePool(
      noun,
      pool("any", ...files).lines.filter(({ credit }) => credit.speaker === speaker),
    );

  it("takes only that character's lines, of 4 to 6 words", async () => {
    const lines = said("Nobody", "Nobody line", "4", "5", "6");
    const result = await capture(["--character", "nobody"]);
    expect(result.stdout).toBe(expectedPhrase({ pool: lines }));
    expect(result.stderr).toContain("— Nobody, ");
    expect(result.stderr).toContain("someone who knows it's one of Nobody's lines.");
    expect((await capture(["--character", " NO-body", "--explain"])).stderr).toContain(
      "1 random Nobody line, 1 of 4,503",
    );
  });

  it("goes with the other phrase options", async () => {
    const fives = said("Everybody", "line", "5");
    expect((await capture(["--character", "everybody", "--length", "5"])).stdout).toBe(
      expectedPhrase({ pool: fives }),
    );
    const famous = said("Someone", "famous line", "famous");
    expect((await capture(["--character", "someone", "--famous", "--force"])).stdout).toBe(
      expectedPhrase({ pool: famous, force: true }),
    );
  });

  describe("when there are few lines", () => {
    const few: LineFile = [
      ["ban every last spoon", 0, 0, 1],
      ["spoons are banned here", 0, 0, 1],
      ["someone alphabetized the garden gnomes", 0, 1, 1],
    ];
    const read = (name: string) =>
      name === "credits"
        ? CREDITS
        : few.filter(([text]) => text.split(" ").length === Number(name));

    it("puts the extras at random spots, if that's what it takes", async () => {
      const result = await capture(["--character", "someone", "--explain"], {
        shelf: fakeShelf(read),
      });
      expect(result.code).toBe(EXIT.ok);
      expect(result.stderr).toContain("random spots for them");
    });

    it("refuses what's still too weak, unless forced", async () => {
      const set = ["--character", "someone", "--digits", "2", "--symbols", "1", "--lines", "1"];
      const result = await capture([...set, "--place", "end"], { shelf: fakeShelf(read) });
      expect(result).toMatchObject({ code: EXIT.refused, stdout: "" });
      expect((await capture([...set, "--force"], { shelf: fakeShelf(read) })).code).toBe(EXIT.ok);
    });

    it("says so when there are none", async () => {
      const result = await capture(["--character", "everybody"], { shelf: fakeShelf(read) });
      expect(result.code).toBe(EXIT.error);
      expect(result.stderr).toBe(
        "passtivus: Everybody has no lines of that length. Try --length 2-12\n",
      );
    });
  });

  it("takes the character's favorite words in words mode", async () => {
    const result = await words(["--character", "kramer", "--explain"]);
    const kramer = CHARACTER_WORDS.get("Kramer");
    expect(result.stdout).toBe(expectedWords({ pool: kramer }));
    expect(result.stderr).toMatch(/7 random Kramer words, each 1 of 1,\d{3}/);
  });

  it.each([
    [["--character", "nobodi"], `no character called "nobodi". Did you mean Nobody?`],
    [
      ["--character", "babu"],
      `no character called "babu". To see who there is, use: passtivus bookman`,
    ],
    [["--character", ""], `no character called "". To see who`],
    [["words", "--character", "kramar"], `no word list for "kramar". Did you mean Kramer?`],
    [
      ["words", "--character", "puddy"],
      `no word list for "puddy". There is one for Jerry, George, `,
    ],
  ])("helps when it doesn't know who %j is", async (argv, message) => {
    const result = await capture(argv);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "" });
    expect(result.stderr).toContain(message);
  });
});

describe("the talkers", () => {
  it("are other names for no separator and all lowercase", async () => {
    const close = await words(["--close-talker"]);
    expect(close.stdout).toBe(expectedWords({ separator: "" }));
    expect(close.stderr).toContain("Close talker: ");
    expect((await words(["--sep", ""])).stdout).toBe(close.stdout);
    expect((await words(["--sep", ""])).stderr).not.toContain("talker");
    expect((await words(["--sep", "", "--close-talker"])).stdout).toBe(close.stdout);

    const low = await capture(["--low-talker"]);
    expect(low.stdout).toBe(expectedPhrase());
    expect(low.stderr).toContain("Low talker: ");
    expect((await capture(["--lowercase"])).stderr).not.toContain("talker");
  });

  it.each([[["words"]], [[]]])("are refused together, unless forced: %j", async (argv) => {
    const both = [...argv, "--low-talker", "--close-talker"];
    const refused = await capture(both);
    expect(refused).toMatchObject({ code: EXIT.refused, stdout: "" });
    expect(refused.stderr).toContain(`Use capitals, or a separator such as --sep "-", or --force`);

    const forced = await capture([...both, "--force", "--explain"], piped);
    expect(forced.code).toBe(EXIT.ok);
    expect(forced.stdout).toMatch(/^[a-z]+(\d\d[^\w\s])?\n$/);
    expect(forced.stderr).toContain("Warning: nothing shows where one word ends");
  });

  it("explain what running together costs", async () => {
    const { stderr } = await words(["--lowercase", "--sep", "", "--force", "--explain"], piped);
    expect(stderr).toContain("84.0 bits  7 random words, each 1 of 4,096\n");
    expect(stderr).toContain("-9.6 bits  up to 729 sets of words can read the same\n");
  });
});

describe("--no-repeats", () => {
  it("never uses a word twice, and says so by its other name", async () => {
    const result = await words(["--no-repeats", "--words", "64"]);
    const made = result.stdout.trim().split("-");
    expect(new Set(made).size).toBe(64);
    expect(result.stdout).toBe(expectedWords({ noRepeats: true, words: 64 }));
    const joke = await words(["--no-double-dip", "--words", "64"]);
    expect(joke.stdout).toBe(result.stdout);
    expect(joke.stderr).toContain("No double-dipping");
  });

  it("rounds down what's left of the strength", async () => {
    expect((await words(["--no-repeats"])).stderr).toContain("71 bits · ");
  });
});

describe("--mask", () => {
  it("shows only the ends of the words, and what that leaves", async () => {
    const result = await words(["--copy", "--mask"]);
    const made = expectedWords().trim();
    const ends = made.split("-");
    expect(result.copied).toEqual([made]);
    expect(result.stderr).toContain(`\n${ends[0]} yada yada yada ${ends[5]}\n`);
    expect(result.stderr).toContain("Anyone who sees that still has 48 bits to guess.\n");
    for (const hidden of ends.slice(1, 5)) expect(result.stderr).not.toContain(hidden);
    expect(await words(["--copy", "--yada"])).toEqual(result);
    expect((await words(["--copy", "--mask", "--no-tinsel"])).stderr).toContain(
      `${ends[0]} *** *** *** ${ends[5]}\n`,
    );
  });

  it("gives nothing else away: no digits, symbols, capitals or number of words", async () => {
    const extras = ["--caps", "9", "--digits", "9", "--symbols", "9", "--place", "random"];
    const { stderr } = await words(["--copy", "--mask", "--words", "9", ...extras]);
    expect(stderr).toMatch(/\n[a-z]+ yada yada yada [a-z]+\n {2}Anyone/);
  });

  it("counts a canon word at the start as one", async () => {
    // 9 + 6 × 12 is 81 bits. The ends are worth 9 and 12.
    const { stderr } = await words(["--copy", "--mask", "--words", "7", "--canon", "1"]);
    expect(stderr).toContain("still has 60 bits to guess");
  });

  it.each([
    ["a phrase, since its ends give a line away", []],
    ["three words, since the ends are most of them", ["words", "--words", "3"]],
    ["words that run together", ["words", "--lowercase", "--sep", "", "--force"]],
    // Estelle's are worth 7.7 bits each, so the other two would be worth only 15.
    ["words that need all four", ["words", "--words", "4", "--character", "estelle"]],
  ])("hides all of %s", async (_, argv) => {
    const { stderr, copied } = await capture([...argv, "--copy", "--mask"]);
    expect(stderr).toMatch(/\n\nyada yada yada\n\n/);
    expect(stderr).not.toContain("Anyone who sees");
    for (const word of copied[0]?.match(/[a-z]{3,}/g) ?? []) expect(stderr).not.toContain(word);
  });

  it("is silent when piped, like --copy", async () => {
    expect(await words(["--copy", "--mask"], piped)).toMatchObject({ stdout: "", stderr: "" });
  });

  it("needs --copy, or nobody could use the passphrase", async () => {
    const result = await words(["--mask"]);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "" });
    expect(result.stderr).toContain("so it needs --copy");
  });
});

describe("eggs that depend on the result", () => {
  it("celebrates a line from the Festivus episode, once, where the credit is shown", async () => {
    const credits = { ...CREDITS, episodes: CREDITS.episodes.map(() => ["S09E10", "The Pole"]) };
    const read = (name: string) => (name === "credits" ? credits : fakeLineFile(name));
    const miracle = "It's a Festivus miracle!";
    const { stderr } = await capture(["--lines", "2"], { shelf: fakeShelf(read) });
    expect(stderr.split(miracle)).toHaveLength(2);
    expect((await capture([])).stderr).not.toContain(miracle);
    // It would give away the episode that --copy keeps quiet about.
    expect((await capture(["--copy"], { shelf: fakeShelf(read) })).stderr).not.toContain(miracle);
    expect((await capture(["--no-tinsel"], { shelf: fakeShelf(read) })).stderr).not.toContain(
      miracle,
    );
  });

  it("finds 100 bits worth a mention", async () => {
    expect((await words(["--bits", "100"])).stderr).toContain("That's gold!");
    expect((await words(["--bits", "90"])).stderr).not.toContain("That's gold!");
  });
});

describe("pools", () => {
  it("lists what there is to pick from, and what each pick is worth", async () => {
    const { code, stdout, stderr } = await capture(["pools"]);
    expect({ code, stderr }).toEqual({ code: EXIT.ok, stderr: "" });
    expect(stdout).toMatch(/^ {2}script +4,096 +12\.0 bits {2}█{12} +the default$/m);
    expect(stdout).toMatch(/^ {2}canon +512 +9\.0 bits {2}█{9} +--canon <n>$/m);
    expect(stdout).toMatch(/^ {2}5 words +4,504 +12\.1 bits {2}█{12} +the default$/m);
    expect(stdout).toMatch(/^ {2}12 words +4,504 +12\.1 bits {2}█{12} +--length 12$/m);
    expect(stdout).toMatch(/^ {2}famous +256 +8\.0 bits {2}█{8} +--famous$/m);
    expect(stdout).toMatch(/^ {2}Someone +– +4,506 +12\.1 bits {2}█{18}$/m);
    expect(stdout).toMatch(/^ {2}Nobody +– +4,503 +12\.1 bits {2}█{17}▌?$/m);
    expect(stdout).toMatch(/^ {2}Kramer +1,\d{3} +10\.5 bits +–$/m);
    expect(stdout).toContain("Passtivus 1.2.3");
  });

  it("prints JSON on request", async () => {
    const { stdout } = await capture(["pools", "--json"], piped);
    const { words, lines, characters, version } = JSON.parse(stdout);
    expect(version).toBe("1.2.3");
    expect(words[0]).toEqual({ name: "script", size: 4096, bits: 12 });
    expect(lines).toHaveLength(12);
    expect(characters[0]).toEqual({ name: "Someone", words: 0, lines: 4506 });
  });

  it("still knows the words without the lines", async () => {
    const read = () => {
      throw new NoLinesError();
    };
    const { code, stdout } = await capture(["pools"], { shelf: fakeShelf(read) });
    expect(code).toBe(EXIT.ok);
    expect(stdout).toContain(
      "\n  The lines from the show aren't here yet.\n  To get them: passtivus library-card\n",
    );
    expect(stdout).toMatch(/^ {2}Kramer +1,\d{3} +10\.5 bits$/m);
  });

  it("fits in 80 columns, and in fewer without the bars", async () => {
    for (const [overrides, most, draws] of [
      [piped, 80, false],
      [{ columns: 80 }, 80, true],
      [{ columns: 60 }, 60, false],
    ] as const) {
      const { stdout } = await capture(["pools"], overrides);
      for (const line of stdout.split("\n")) expect(line.length).toBeLessThanOrEqual(most);
      expect(stdout.includes("█")).toBe(draws);
    }
  });
});

describe("famous lines", () => {
  it("are refused with the usual extras", async () => {
    const result = await capture(["--famous"]);
    expect(result).toMatchObject({ code: EXIT.refused, stdout: "" });
    expect(result.stderr).toContain(
      "only 17 bits; the minimum is 20. Use more digits or symbols, --place random or --lines 2, or",
    );
  });

  it("come with a warning, and no word of what they're good for", async () => {
    for (const argv of [["--force"], ["--place", "random"], ["--bits", "70"]]) {
      const { stderr } = await capture(["--famous", ...argv]);
      expect(stderr).toContain("That's a famous line. Attackers know it too.\n");
      expect(stderr).not.toMatch(/good for/i);
      const plain = await capture(["--famous", "--no-tinsel", ...argv]);
      expect(plain.stderr).toContain("Famous lines are in public quote lists");
    }
  });
});

describe("regift", () => {
  it("is phrase with another credit line", async () => {
    const [regift, phrase] = [await capture(["regift"]), await capture(["phrase"])];
    expect(regift.stderr).toContain("  Regifted from ");
    expect(regift).toEqual({
      ...phrase,
      stderr: phrase.stderr.replace("  — ", "  Regifted from "),
    });
  });

  it("says it plainly without tinsel", async () => {
    expect((await capture(["regift", "--no-tinsel"])).stderr).toContain("  Said by ");
  });
});

describe("check", () => {
  const check = (password: string, argv: string[] = [], overrides: Partial<Host> = {}) =>
    capture(["check", ...argv], { readPassword: async () => password, ...overrides });

  it("says how strong a password looks and what's wrong with it, on stdout", async () => {
    const result = await check("letmein");
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toMatch(/^\n {2}█░{4}( ░{5}){4} {2}About 4 bits · too weak\n\n/);
    expect(result.stdout).toContain("  The Airing of Grievances\n\n  ✗ It's a common");
    expect(result.stdout).toContain("\n  ✗ It's short.");
    expect(result.stdout).toContain("This is an estimate.");
    expect(result.stdout).toContain("For a stronger one, use: passtivus big-salad\n");
    expect(result.stderr).toBe("\n");
  });

  it("answers to airing as well", async () => {
    expect(await capture(["airing"])).toEqual(await capture(["check"]));
  });

  it("recognizes what Passtivus made, at its real strength", async () => {
    const phrase = await check(expectedPhrase().trim());
    expect(phrase.stdout).toContain("About 22 bits · Shrinkage (weak)");
    expect(phrase.stdout).toContain("a line from the show");
    const famous = await check(
      expectedPhrase({ pool: pool("famous line", "famous"), force: true }).trim(),
    );
    expect(famous.stdout).toContain("a famous line from the show");
    // 72 if none of them happens to be a canon word, and 3 less for each one that is.
    const words = expectedWords().trim();
    const canon = words.split("-").filter((word) => CANON.words.includes(word)).length;
    expect((await check(words)).stdout).toContain(`About ${72 - 3 * canon} bits`);
  });

  it("never repeats the password", async () => {
    for (const password of ["letmein", "kX9#vQ2$mL7p", "nobody irons a wetsuit twice"]) {
      for (const argv of [[], ["--json"], ["--no-tinsel"]]) {
        const { stdout, stderr } = await check(password, argv);
        expect(stdout + stderr).not.toContain(password);
      }
    }
  });

  it("says what a random password would be worth", async () => {
    const { stdout } = await check("kX9#vQ2$mL7p");
    expect(stdout).toContain("About 39 bits");
    expect(stdout).toContain("If a password generator picked every character, it's about 78 bits.");
    expect(stdout).not.toContain("For a stronger one");
  });

  it("prints JSON on request", async () => {
    const result = await check("letmein", ["--json"], piped);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      mode: "check",
      estimate: true,
      bits: 4,
      tier: "refused",
      grievances: [
        { kind: "common", text: expect.any(String) },
        { kind: "short", text: expect.any(String) },
      ],
      linesKnown: true,
    });
  });

  it("still works without the lines, and says so", async () => {
    const read = () => {
      throw new NoLinesError();
    };
    const result = await check("letmein", [], { shelf: fakeShelf(read) });
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toContain(
      "\n\n  The lines from the show aren't here yet, so it didn't look for them.\n" +
        "  To get them: passtivus library-card\n\n",
    );
    expect(
      JSON.parse((await check("letmein", ["--json"], { shelf: fakeShelf(read) })).stdout),
    ).toMatchObject({
      linesKnown: false,
    });
  });

  it("knows George's code", async () => {
    expect((await check("Bosco")).stdout).toMatch(
      /^\n {2}Everyone knows your code is Bosco, George\.\n\n/,
    );
    expect((await check("Bosco", ["--no-tinsel"])).stdout).not.toContain("George");
    expect((await check("boscoo")).stdout).not.toContain("George");
  });

  it.each([
    [["check", "hunter2"]],
    [["check", "--hunter2"]],
    [["airing", "-hunter2"]], // -h is an option, and -u isn't
    [["check", "-secret"]], // the same as --sep ecret
    [["check", "--json=hunter2"]],
    [["--hunter2", "check"]],
    [["check", "--", "-hunter2"]],
    [["understudy", "hunter2"]],
    [["understudy", "--hunter2"]],
  ])("refuses a password on the command line, without repeating it: %j", async (argv) => {
    const readPassword = () => Promise.reject(new Error("shouldn't ask"));
    expect(await capture(argv, { readPassword })).toMatchObject({
      code: EXIT.error,
      stdout: "",
      stderr:
        `passtivus: "${argv.find((arg) => /^(check|airing|understudy)$/.test(arg))}" asks for the password ` +
        "itself. One typed as part of a command is saved in your shell's history, so clear it " +
        "from there. For options, try --help.\n",
    });
  });

  it("stops when cancelled", async () => {
    const readPassword = () => Promise.reject(new CancelledError());
    expect(await capture(["check"], { readPassword })).toMatchObject({
      code: EXIT.error,
      stdout: "",
      stderr: "\npasstivus: cancelled. Get out!\n",
    });
    expect((await capture(["check", "--no-tinsel"], { readPassword })).stderr).toBe(
      "\npasstivus: cancelled\n",
    );
  });
});

describe("--out-there", () => {
  const sha1 = (text: string) => createHash("sha1").update(text).digest("hex").toUpperCase();
  /** The service, with these passwords in it, and a note of what it was asked. */
  function service(leaked: Record<string, number> = {}) {
    const asked: string[] = [];
    const leakedHashes = async (start: string) => {
      asked.push(start);
      const real = Object.entries(leaked).map(([text, times]) => [sha1(text), times] as const);
      const found = real.filter(([hash]) => hash.startsWith(start));
      return [["0".repeat(40), 0] as const, ...found]
        .map(([hash, times]) => `${hash.slice(5)}:${times}`)
        .join("\r\n");
    };
    return { asked, leakedHashes };
  }
  const offline = async () => {
    throw new LookupError("couldn't be reached (ENOTFOUND)");
  };
  const NOT_FOUND = "It isn't in any breach that Have I Been Pwned knows of.";
  const JOKE = "It's out there, and it's loving every minute of it.";

  it("says that a result hasn't leaked, and what asking gave away", async () => {
    const { asked, leakedHashes } = service();
    const { code, stdout, stderr } = await capture(["--out-there"], { leakedHashes });
    expect(code).toBe(EXIT.ok);
    expect(stdout).toBe(expectedPhrase());
    expect(asked).toEqual([sha1(stdout.trimEnd()).slice(0, 5)]);
    expect(stderr).toContain(
      `\n\n  ${NOT_FOUND}\n  That sent 5 characters of its hash.\n` +
        "  Anyone who sees them has about 2 bits left to guess.\n\n",
    );
    expect(stderr).toContain("22 bits · "); // the recipe's strength, as always
    const strong = await words(["--out-there"], { leakedHashes });
    expect(strong.stderr).toContain("has about 52 bits left to guess.");
    const weak = await capture(["--famous", "--force", "--out-there"], { leakedHashes });
    expect(weak.stderr).toContain("has almost nothing left to guess.");
  });

  it("flags one that has, and never swaps it for another", async () => {
    const made = expectedPhrases({}, 3).map(({ passphrase }) => passphrase);
    const { leakedHashes } = service({ [made[0] as string]: 1, [made[1] as string]: 1234 });
    const one = await capture(["--out-there"], { leakedHashes });
    expect(one).toMatchObject({ code: EXIT.ok, stdout: `${made[0]}\n` });
    expect(one.stderr).toContain(
      `\n\n  ${JOKE}\n  Warning: this one has leaked (seen once). Don't use it.\n\n`,
    );
    const three = await capture(["--out-there", "-n", "3"], { leakedHashes });
    expect(three.stdout).toBe(made.map((each) => `${each}\n`).join(""));
    expect(three.stderr).toContain("Warning: number 1 of these 3 has leaked (seen once).");
    expect(three.stderr).toContain("Warning: number 2 of these 3 has leaked (seen 1,234 times).");
    expect(three.stderr).not.toContain("number 3");
    expect(three.stderr).toContain("has about 2 bits left to guess for each.");
  });

  it("looks up as many as there are, in order", async () => {
    const { asked, leakedHashes } = service();
    const { stdout, stderr } = await words(["--out-there", "-n", "25"], { leakedHashes });
    const made = stdout.trimEnd().split("\n");
    expect(asked).toEqual(made.map((each) => sha1(each).slice(0, 5)));
    expect(stderr).toContain("None of these 25 is in any breach");
  });

  it("answers on stderr when piped or copied, and in JSON", async () => {
    const [{ passphrase }] = expectedPhrases() as [Phrase];
    const { leakedHashes } = service({ [passphrase]: 7 });
    const flagged = "Warning: this one has leaked (seen 7 times).";
    expect(await capture(["--out-there"], { ...piped, leakedHashes })).toMatchObject({
      stdout: `${passphrase}\n`,
      stderr: `${flagged} Don't use it.\n`,
    });
    const copied = await capture(["--out-there", "--copy", "--yada"], { leakedHashes });
    expect(copied.copied).toEqual([passphrase]);
    expect(copied.stderr).toContain(flagged);
    expect(copied.stderr).not.toContain(passphrase);
    const json = await capture(["--out-there", "--json"], { ...piped, leakedHashes });
    expect(json.stderr).toBe("");
    expect(JSON.parse(json.stdout).results[0]).toMatchObject({ passphrase, breaches: 7 });
    expect(JSON.parse((await capture(["--json"])).stdout).results[0]).not.toHaveProperty(
      "breaches",
    );
  });

  it("says in JSON what's left to guess, and only if something was sent", async () => {
    const { leakedHashes } = service();
    const json = async (argv: string[]) =>
      JSON.parse((await capture([...argv, "--json"], { leakedHashes })).stdout);
    expect(await json(["--out-there"])).toMatchObject({ bits: 22, bitsAfterLookup: 2 });
    expect(await json(["words", "--out-there"])).toMatchObject({ bits: 72, bitsAfterLookup: 52 });
    expect(await json(["--famous", "--force", "--out-there"])).toMatchObject({
      bitsAfterLookup: 0,
    });
    const airing = await json(["airing", "--out-there"]);
    expect(airing.bitsAfterLookup).toBe(airing.bits - 20);
    for (const argv of [[], ["airing"]]) {
      expect(await json(argv)).not.toHaveProperty("bitsAfterLookup");
    }
  });

  it("says that it's busy, on a line that's gone before anything else is printed", async () => {
    for (const [argv, text] of [
      [["--out-there"], "  Looking it up…"],
      [["--out-there", "-n", "3"], "  Looking them up…"],
      [["airing", "--out-there"], "  Looking it up…"],
    ] as const) {
      const lines: string[] = [];
      const redraw = (line: string) => lines.push(line);
      const leakedHashes = async () => {
        lines.push("(asked)");
        return `${"0".repeat(35)}:0`;
      };
      const stdout = () => lines.push("(printed)");
      await capture([...argv], { redraw, leakedHashes, stdout });
      expect(lines.filter((line, i) => line !== lines[i - 1])).toEqual([
        text,
        "(asked)",
        "",
        "(printed)",
      ]);
      // A failure doesn't leave it behind either.
      lines.length = 0;
      const { stderr } = await capture([...argv], { redraw, leakedHashes: offline });
      expect(lines).toEqual([text, ""]);
      expect(stderr).toContain("Couldn't look anything up");
    }
    const { leakedHashes } = service();
    const plain = await capture(["--out-there", "--no-tinsel"], { leakedHashes });
    expect(plain.stderr).toMatch(/^ {2}Looking it up…\n\n/);
    expect((await capture(["--out-there"], { ...piped, leakedHashes })).stderr).not.toContain(
      "Looking",
    );
  });

  it("gives up on the others once one of them fails", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const leakedHashes = (_start: string, signal?: AbortSignal) => {
      signals.push(signal);
      return signals.length === 3 ? offline() : new Promise<string>(() => {});
    };
    const { code, stdout } = await capture(["--out-there", "-n", "25"], { leakedHashes });
    expect({ code, stdout }).toEqual({ code: EXIT.error, stdout: "" });
    expect(signals).toHaveLength(10);
    expect(signals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("keeps what's typed off the screen while airing asks, if someone can type", async () => {
    const { leakedHashes } = service();
    let quiet = 0;
    const undisturbed: Host["undisturbed"] = (work) => {
      quiet++;
      return work(new AbortController().signal);
    };
    await capture(["airing", "--out-there"], { leakedHashes, undisturbed });
    expect(quiet).toBe(1);
    // A pipe has no keys, and reading from it would take what's meant for something else.
    await capture(["airing", "--out-there"], { leakedHashes, undisturbed, keyboard: false });
    await capture(["--out-there"], { leakedHashes, undisturbed });
    expect(quiet).toBe(1);
    const cancelled = await capture(["airing", "--out-there"], {
      undisturbed: () => Promise.reject(new CancelledError()),
    });
    expect(cancelled).toMatchObject({ code: EXIT.error, stdout: "" });
    expect(cancelled.stderr).toContain("cancelled");
  });

  it.each([[[]], [["-n", "20"]], [["--copy"]], [["--json"]], [["airing"]], [["airing", "--json"]]])(
    "fails without printing anything if it can't ask: %j",
    async (argv) => {
      const result = await capture([...argv, "--out-there"], { leakedHashes: offline });
      expect(result).toMatchObject({ code: EXIT.error, stdout: "", copied: [] });
      expect(result.stderr.replace(/ {2}Looking (it|them) up…\n/, "").trim()).toBe(
        "passtivus: Couldn't look anything up: Have I Been Pwned couldn't be reached " +
          "(ENOTFOUND). Everything else works offline, without --out-there",
      );
    },
  );

  it("asks nothing about a result that's refused", async () => {
    const { asked, leakedHashes } = service();
    const result = await capture(["--famous", "--out-there"], { leakedHashes });
    expect(result.code).toBe(EXIT.refused);
    expect(asked).toEqual([]);
  });

  it("tells airing about it, whatever the password looks like", async () => {
    const password = "kX9#vQ2$mL7p";
    const readPassword = async () => password;
    const { asked, leakedHashes } = service({ [password]: 52_000 });
    const { code, stdout } = await capture(["airing", "--out-there"], {
      readPassword,
      leakedHashes,
    });
    expect(code).toBe(EXIT.ok);
    expect(asked).toEqual([sha1(password).slice(0, 5)]);
    expect(stdout).toContain(`\n  ${JOKE}\n\n`);
    expect(stdout).toContain("About 31 bits · Shrinkage (weak)");
    expect(stdout).toContain(
      "\n  ✗ It has leaked (seen 52,000 times). Attackers try those early: don't use it.\n",
    );
    expect(stdout).not.toContain("If a password generator picked every character");
    expect(stdout).not.toContain(password);
    const json = await capture(["airing", "--out-there", "--json"], { readPassword, leakedHashes });
    expect(JSON.parse(json.stdout)).toMatchObject({
      bits: 31,
      breaches: 52_000,
      grievances: [{ kind: "leaked" }],
    });
  });

  it("doesn't call a password strong for not having leaked", async () => {
    const { leakedHashes } = service();
    const { stdout } = await capture(["airing", "--out-there"], { leakedHashes });
    const without = await capture(["airing"]);
    const added =
      `  ${NOT_FOUND}\n  That alone doesn't make it strong.\n` +
      "  Looking it up sent 5 characters of its hash.\n" +
      "  Against anyone who sees them, it's worth up to 20 bits less.\n";
    expect(stdout).toContain(added);
    expect(stdout.replace(added, "")).toBe(without.stdout);
    const json = await capture(["airing", "--out-there", "--json"], { leakedHashes });
    expect(JSON.parse(json.stdout).breaches).toBe(0);
    expect(JSON.parse((await capture(["airing", "--json"])).stdout)).not.toHaveProperty("breaches");
  });

  it("can't raise an estimate", async () => {
    const readPassword = async () => "password";
    const { leakedHashes } = service({ password: 9 });
    const bits = async (argv: string[]) =>
      JSON.parse((await capture(argv, { readPassword, leakedHashes })).stdout).bits;
    expect(await bits(["airing", "--json", "--out-there"])).toBe(await bits(["airing", "--json"]));
  });

  it("goes by its plain name too", async () => {
    const { leakedHashes } = service();
    for (const argv of [["words"], ["airing"]]) {
      expect(await capture([...argv, "--breach-check"], { leakedHashes })).toEqual(
        await capture([...argv, "--out-there"], { leakedHashes }),
      );
    }
  });
});

describe("rehearse", () => {
  /** Answers the prompts one after another, and notes what was asked and how long it waited. */
  function person(...answers: string[]) {
    const prompts: string[] = [];
    const waits: number[] = [];
    const host: Partial<Host> = {
      readPassword: async (prompt) => {
        prompts.push(prompt);
        const answer = answers.shift();
        if (answer === undefined) throw new CancelledError();
        return answer;
      },
      pause: async (ms) => {
        waits.push(ms / 1000);
      },
    };
    return { prompts, waits, host };
  }
  const SECRET = "wetsuit-gnome-iron";

  it("asks for it five times, further and further apart", async () => {
    const { prompts, waits, host } = person(...Array<string>(6).fill(SECRET));
    const result = await capture(["rehearse"], host);
    expect(result).toMatchObject({ code: EXIT.ok, stdout: "", copied: [] });
    expect(prompts).toHaveLength(6);
    expect(prompts[5]).toBe("  ●●●●○  From memory, 5 of 5: ");
    expect(waits).toEqual([5, 15, 30, 60]);
    expect(result.stderr).toMatch(
      / That's it\.\n\n {2}✓ That's 5 out of 5\. It's yours now\.\n\n$/,
    );
  });

  it("counts down on one line, and clears that afterwards", async () => {
    const { host } = person(...Array<string>(3).fill(SECRET)); // then it's cancelled
    const lines: string[] = [];
    const watching: Partial<Host> = {
      ...host,
      redraw: (line) => {
        lines.push(line);
      },
      pause: async (ms, tick) => {
        for (let left = ms / 1000; left > 0; left--) tick?.(left);
      },
    };
    const { stderr } = await capture(["rehearse"], watching);
    expect(stderr).not.toContain("Think of something else");
    expect(lines).toHaveLength(5 + 1 + 15 + 1);
    expect(lines.slice(3, 6)).toEqual([
      `  ${"█".repeat(12)}${"░".repeat(8)}   2 s · Think of something else. (Enter: right now)`,
      `  ${"█".repeat(16)}${"░".repeat(4)}   1 s · Think of something else. (Enter: right now)`,
      "",
    ]);
    // It has to fit on the line that it goes back to the start of.
    for (const line of lines) expect(line.length).toBeLessThan(80);

    const stops = { ...watching, pause: () => Promise.reject(new CancelledError()) };
    const cancelled = await capture(["rehearse"], {
      ...person(SECRET, SECRET).host,
      redraw: stops.redraw,
      pause: stops.pause,
    });
    expect(cancelled.code).toBe(EXIT.error);
    expect(lines.at(-1)).toBe("");
  });

  it("shows only the time once the terminal gets too narrow for the rest", async () => {
    const lines: string[] = [];
    let columns = 80;
    const { host } = fakeHost({
      ...person(SECRET, SECRET).host,
      redraw: (line) => {
        lines.push(line);
      },
      pause: async (_ms, tick) => {
        tick?.(5);
        columns = 40;
        tick?.(4);
      },
    });
    Object.defineProperty(host, "columns", { get: () => columns });
    await run(["rehearse"], host);
    expect(lines).toEqual([expect.stringContaining("Think of something else"), "   4 s", ""]);
  });

  it("says it once instead where a line can't be redrawn, or tinsel is off", async () => {
    const redraw = () => {
      throw new Error("shouldn't redraw");
    };
    for (const [argv, overrides] of [
      [["--no-tinsel"], { redraw }],
      [[], { redraw, columns: 60 }],
      [[], {}],
    ] as const) {
      const { host } = person(SECRET, SECRET, SECRET);
      const { stderr } = await capture(["rehearse", ...argv], { ...host, ...overrides });
      expect(stderr).toMatch(/Next in 5 seconds\. Think of something\s+else\./);
    }
  });

  it("has no margin or dots when its results are piped", async () => {
    const { prompts, host } = person(SECRET, SECRET);
    await capture(["rehearse"], { ...host, ...piped });
    expect(prompts.slice(0, 2)).toEqual([
      "Passphrase to practice (it stays hidden): ",
      "From memory, 1 of 5: ",
    ]);
  });

  it("allows two misses in a round, and stops at the third", async () => {
    const almost = person(SECRET, "no", "", SECRET, "no", "no", SECRET);
    const cancelled = await capture(["rehearse"], almost.host);
    expect(cancelled.stderr).not.toContain("misses in a row");
    expect(almost.prompts.at(-1)).toBe("  ●●○○○  From memory, 3 of 5: ");

    const stuck = person(SECRET, "no", "", "wetsuit-gnome", SECRET);
    const { code, stderr } = await capture(["rehearse"], stuck.host);
    expect(code).toBe(EXIT.ok);
    expect(stderr).toMatch(/3 misses in a row\. Have another look at it, then start over\.\n\n$/);
    expect(stuck.prompts).toHaveLength(4);
  });

  it("never prints any of it, right or wrong", async () => {
    const { host } = person(SECRET, "wetsuit-gnome", SECRET, SECRET, SECRET, SECRET, SECRET);
    const { stdout, stderr } = await capture(["rehearse"], host);
    expect(stdout + stderr).not.toMatch(/wetsuit|gnome|iron/i);
  });

  it("needs a passphrase, and a terminal", async () => {
    expect((await capture(["rehearse"], person("").host)).stderr).toContain("no password there");
    expect(await capture(["rehearse"], { keyboard: false })).toMatchObject({
      code: EXIT.error,
      stderr: "passtivus: rehearse needs a terminal to type in\n",
    });
  });

  it.each([[["rehearse", SECRET]], [["rehearse", "-secret"]], [["rehearse", "--wetsuit-gnome"]]])(
    "doesn't take it from the command line, or repeat it: %j",
    async (argv) => {
      const { code, stderr } = await capture(argv);
      expect(code).toBe(EXIT.error);
      expect(stderr).toContain(`"rehearse" asks for the password itself.`);
      expect(stderr).not.toMatch(/wetsuit|gnome|secret/i);
    },
  );
});

describe("import and export", () => {
  const made = Array.from({ length: 150 }, (_, i) => `zz${spell(i)}`);
  function spell(n: number): string {
    return [...String(n)].map((digit) => "abcdefghij"[Number(digit)]).join("");
  }
  const LIST = made.join("\n");

  /** A computer that remembers its settings from one command to the next. */
  function computer(settings?: string) {
    const disk = { settings };
    const type = (argv: string[], file = "", overrides: Partial<Host> = {}) =>
      capture(argv, {
        settingsFile: {
          path: "/home/art/settings.json",
          read: () => disk.settings,
          write: (text) => {
            disk.settings = text;
          },
        },
        readFile: () => file,
        ...overrides,
      });
    return { disk, type };
  }

  it("saves a word list, and --imported picks from it", async () => {
    const { type } = computer();
    const result = await type(["import", "list.txt"], LIST);
    expect(result).toMatchObject({
      code: EXIT.ok,
      stdout:
        "\n  Vandelay Industries, importer/exporter.\n\n" +
        "  ✓ Imported 150 words, worth 7.2 bits each.\n\n" +
        "  To use them: passtivus big-salad --imported\n\n" +
        "  Saved in /home/art/settings.json\n\n",
      stderr: "",
    });
    const own = new WordPool("imported", made);
    const { stdout, stderr } = await type(["words", "--imported", "--explain"]);
    expect(stdout).toBe(expectedWords({ pool: own }));
    expect(stderr).toContain("10 random imported words, each 1 of 150");
    // Only when asked for.
    expect((await type(["words"])).stdout).toBe(expectedWords());
    expect((await type(["pools"])).stdout).toMatch(/imported +150 +7\.2 bits +█{7} +--imported/);
  });

  it("tells check about the list", async () => {
    const { type } = computer();
    const readPassword = async () => made.slice(3, 9).join("-");
    const bits = async () =>
      JSON.parse((await type(["check", "--json"], "", { readPassword })).stdout).bits;
    const before = await bits();
    await type(["import", "list.txt"], LIST);
    expect(await bits()).toBe(43); // 6 × 7.2
    expect(before).toBeGreaterThan(43);
  });

  it("reads Diceware lists, and says what it left out", async () => {
    const dice = made.map((word, i) => `${11111 + i}\t${word.toUpperCase()}`).join("\r\n");
    const { type, disk } = computer();
    const { stdout } = await type(
      ["import", "x"],
      `\uFEFF# mine\n\n${dice}\nt-shirt\n1 ${made[0]}\n`,
    );
    expect(stdout).toContain("Imported 150 words");
    expect(stdout).toContain("lines that aren't one word of letters a to z (1), repeats (1).");
    expect(JSON.parse(disk.settings ?? "")).toEqual({ "word-list": made.join(" ") });
  });

  it("uses saved settings, unless something else is typed", async () => {
    const { type } = computer();
    const file = { phrase: { digits: 4 }, words: { bits: 90, sep: "." }, "no-tinsel": true };
    expect((await type(["import", "x"], JSON.stringify(file))).code).toBe(EXIT.ok);
    expect((await type([])).stdout).toBe(expectedPhrase({ digits: 4 }));
    expect((await type(["regift"])).stdout).toBe(expectedPhrase({ digits: 4 }));
    expect((await type([])).stderr).not.toContain("Serenity");
    expect((await type(["words"])).stdout).toBe(expectedWords({ bits: 90, separator: "." }));
    expect((await type(["words", "-b", "50"])).stdout).toBe(
      expectedWords({ bits: 50, separator: "." }),
    );
    // Not 90 bits' worth of words, nor an error about having both.
    expect((await type(["words", "-w", "3"])).stdout).toBe(
      expectedWords({ words: 3, separator: "." }),
    );
    expect((await type(["words", "--defaults"])).stdout).toBe(expectedWords());
  });

  it("exports what it can import again", async () => {
    const file = {
      phrase: { length: "4-6", sep: "007", place: "random", digits: 3 },
      words: { imported: true, "no-double-dip": true, "symbol-set": "12", symbols: 1 },
      "word-list": made.join(" "),
    };
    const first = computer();
    // Digits as symbols aren't allowed, so this fails, and nothing is saved.
    expect((await first.type(["import", "x"], JSON.stringify(file))).stderr).toMatch(
      /settings for "words" don't work: .*symbols?/i,
    );
    expect(first.disk.settings).toBeUndefined();

    file.words["symbol-set"] = "!?";
    await first.type(["import", "x"], JSON.stringify(file));
    const { stdout, stderr } = await first.type(["export"], "", piped);
    expect(JSON.parse(stdout)).toEqual(file);
    expect(stderr).toBe("");
    const second = computer();
    await second.type(["import", "x"], stdout);
    expect(second.disk.settings).toBe(first.disk.settings);
    expect((await second.type(["words"])).stdout).toBe((await first.type(["words"])).stdout);
  });

  it("replaces all of the settings with a file of them, and only the list with a list", async () => {
    const { type, disk } = computer();
    await type(["import", "x"], '{ "phrase": { "digits": 3 } }');
    await type(["import", "x"], LIST);
    expect(Object.keys(JSON.parse(disk.settings ?? ""))).toEqual(["phrase", "word-list"]);
    expect((await type(["import", "x"], "{}")).stdout).toContain("back to how it was at first");
    expect(disk.settings).toBe("{}\n");
    expect((await type(["export"])).stderr).toContain("nothing has been imported yet");
  });

  it("keeps the word list when a file of settings has none, unless it's empty", async () => {
    const { type, disk } = computer();
    await type(["import", "x"], LIST);
    const { code, stdout } = await type(["import", "x"], '{ "words": { "imported": true } }');
    expect(code).toBe(EXIT.ok);
    expect(stdout).toContain("the settings from before, but your list of 150 words stays.");
    expect((await type(["words"])).stdout).toBe(
      expectedWords({ pool: new WordPool("imported", made) }),
    );
    await type(["import", "x"], '{ "phrase": { "digits": 3 } }');
    expect(Object.keys(JSON.parse(disk.settings ?? ""))).toEqual(["phrase", "word-list"]);
    // A list in the file wins, and an empty file clears everything.
    const other = made.map((word) => `${word}x`).join(" ");
    await type(["import", "x"], JSON.stringify({ "word-list": other }));
    expect(JSON.parse(disk.settings ?? "")).toEqual({ "word-list": other });
    await type(["import", "x"], "{}");
    expect(disk.settings).toBe("{}\n");
  });

  it.each([
    ['{ "words": { "force": true } }', `"force" can't be saved for "words"`],
    ['{ "words": { "yada": true } }', `"yada" can't be saved`],
    ['{ "words": { "out-there": true } }', `"out-there" can't be saved`],
    ['{ "phrase": { "breach-check": true } }', `"breach-check" can't be saved`],
    ['{ "words": { "__proto__": 1 } }', `"__proto__" can't be saved`],
    ['{ "words": { "lines": 2 } }', `"lines" can't be saved for "words"`],
    ['{ "phrase": { "canon": 2 } }', `"canon" can't be saved for "phrase"`],
    ['{ "words": { "words": 1 } }', `settings for "words" don't work: That's only 12 bits`],
    ['{ "words": { "imported": true } }', "no word list of your own yet"],
    ['{ "words": { "lowercase": "yes" } }', '"lowercase" must be true or false'],
    ['{ "words": { "bits": [90] } }', '"bits" must be a number or text'],
    ['{ "words": { "bits": -4 } }', `settings for "words" don't work`],
    ['{ "words": { "sep": "\\u001b[2J" } }', "can't contain letters or control characters"],
    ['{ "words": 5 }', '"words" must be a JSON object'],
    ['{ "seed": 5 }', `there's no setting called "seed"`],
    ['{ "no-tinsel": "please" }', '"no-tinsel" must be true or false'],
    ['{ "word-list": ["a"] }', '"word-list" must be text'],
    ['{ "word-list": "a b c" }', "at least 128 different words, but this has 3"],
    [`{ "word-list": "${made.join(" ")} ${made[0]}" }`, "twice"],
    ["[]", "must be a JSON object"],
    ['{ "words": ', "isn't valid JSON"],
    ["", "at least 128 different words, but this has 0"],
    ["one\ntwo", "at least 128 different words, but this has 2"],
    ["# Notes\nThis is prose.\nIt has no list.\nword", "doesn't look like a word list"],
  ])("refuses %j, and saves nothing", async (file, message) => {
    const { type, disk } = computer();
    const { code, stdout, stderr } = await type(["import", "x"], file);
    expect(code).toBe(EXIT.error);
    expect(stdout).toBe("");
    expect(stderr).toContain(message);
    expect(disk.settings).toBeUndefined();
  });

  it("refuses a list that's too short for the saved settings", async () => {
    const { type, disk } = computer(
      `{ "words": { "imported": true, "words": 2 }, "word-list": "${Array.from({ length: 1100 }, (_, i) => `yy${spell(i)}`).join(" ")}" }`,
    );
    const before = disk.settings;
    expect((await type(["import", "x"], LIST)).stderr).toContain(`settings for "words" don't work`);
    expect(disk.settings).toBe(before);
  });

  describe("without the lines", () => {
    const shelf = fakeShelf(() => {
      throw new NoLinesError("unreadable", "EACCES in /home/art/lines");
    });

    it.each([
      { digits: 3 },
      { character: "Kramer", length: "4-6", caps: 6 },
      { famous: true, digits: 5, caps: 3 },
      { lines: 8, bits: 150 },
    ])("saves %j, and says that it couldn't try everything", async (phrase) => {
      const { type, disk } = computer();
      const { code, stdout } = await type(["import", "x"], JSON.stringify({ phrase }), { shelf });
      expect(code).toBe(EXIT.ok);
      expect(JSON.parse(disk.settings ?? "")).toEqual({ phrase });
      expect(stdout).toContain(
        "\n\n  The lines from the show can't be read (EACCES in /home/art/lines), so the\n" +
          "  settings for phrases couldn't be fully tried.\n" +
          "  To get them: passtivus library-card\n\n",
      );
    });

    it.each([
      [{ digits: -1 }, "Digits must be a whole number from 0 to 64"],
      [{ lines: 0 }, "Lines must be a whole number from 1 to 8"],
      [{ length: "99" }, "Length must be from 2 to 12 words"],
      [{ place: "nowhere" }, 'Place must be "end" or "random"'],
      [{ "symbol-set": "aa" }, "The symbol set can only hold"],
      [{ bits: 5000 }, "5000 bits is out of reach"],
      [{ length: "4-6", caps: 5 }, "Can't capitalize 5 of 4 words"],
      [{ digits: 0, symbols: 0 }, "is a quote, not a password"],
      [{ digits: 1, symbols: 0 }, "That's below the 20-bit minimum, whatever the lines are"],
      [{ lowercase: true, sep: "", lines: 8 }, "nothing shows where one word ends"],
    ])("refuses %j, which no lines would help, and saves nothing", async (phrase, message) => {
      const { type, disk } = computer();
      const { code, stderr } = await type(["import", "x"], JSON.stringify({ phrase }), { shelf });
      expect(code).toBe(EXIT.error);
      expect(stderr).toContain(`the settings for "phrase" don't work: `);
      expect(stderr).toContain(message);
      expect(disk.settings).toBeUndefined();
      // The real ones are refused too, so nobody is turned away without a reason.
      const { code: withLines } = await computer().type(
        ["import", "x"],
        JSON.stringify({ phrase }),
      );
      expect(withLines).toBe(EXIT.error);
    });

    it("tries settings with more made-up lines than there are real ones", () => {
      const { credits: _, famous: __, ...pools } = EDITION.lines;
      const all = Object.values(pools).reduce((sum, { size }) => sum + size, 0);
      expect(MORE_THAN_ALL).toBeGreaterThan(all);
    });

    it("has nothing to add for a word list", async () => {
      const { type } = computer('{ "phrase": { "digits": 3 } }');
      const { code, stdout } = await type(["import", "x"], LIST, { shelf });
      expect(code).toBe(EXIT.ok);
      expect(stdout).not.toContain("couldn't be fully tried");
    });
  });

  it("says so when saved settings are part of the problem", async () => {
    const { type } = computer('{ "words": { "caps": 1, "digits": 2 } }');
    const hint = "Your saved settings count too (--caps, --digits). To leave them out, add --def";
    expect((await type(["words", "--sep", ""])).stderr).toContain(hint);
    const { stderr } = await computer('{ "words": { "lowercase": true, "sep": "-" } }').type([
      "words",
      "--sep",
      "",
    ]);
    expect(stderr).toContain("Your saved settings count too (--low-talker).");
    // These would go wrong without them too.
    for (const argv of [
      ["-w", "1", "--digits", "0"],
      ["--bits", "x"],
      ["--imported"],
      ["--mask"],
      ["-i", "--copy"],
    ]) {
      const { code, stderr } = await type(["words", ...argv]);
      expect(code).not.toBe(EXIT.ok);
      expect(stderr).not.toContain("saved settings");
    }
  });

  it("gets past broken settings with --defaults, --help or better settings", async () => {
    const { type, disk } = computer("{");
    for (const argv of [["words"], ["check"], ["pools"], ["export"]]) {
      const { code, stdout, stderr } = await type(argv);
      expect([code, stdout]).toEqual([EXIT.error, ""]);
      expect(stderr).toContain("Fix or delete /home/art/settings.json, or add --defaults");
    }
    expect((await type(["words", "--defaults"])).stdout).toBe(expectedWords());
    expect((await type(["--help"])).code).toBe(EXIT.ok);
    // A list goes with the other settings, so those have to be readable.
    expect((await type(["import", "x"], LIST)).stderr).toMatch(/Fix or delete \S+\n$/);
    expect(disk.settings).toBe("{");
    expect((await type(["import", "x"], "{}")).code).toBe(EXIT.ok);
    expect((await type(["words"])).stdout).toBe(expectedWords());
  });

  it("finds the list for --imported, even with --defaults", async () => {
    const { type } = computer();
    await type(["import", "x"], LIST);
    expect((await type(["words", "--imported", "--defaults"])).code).toBe(EXIT.ok);
    expect((await type(["words", "--imported", "--character", "Jerry"])).stderr).toContain(
      "two lists, so pick one",
    );
  });

  it("are both Vandelay: with a file it imports, and without one it exports", async () => {
    const [vandelay, plain] = [computer(), computer()];
    expect(await vandelay.type(["vandelay", "list.txt"], LIST)).toEqual(
      await plain.type(["import", "list.txt"], LIST),
    );
    expect(vandelay.disk.settings).toContain(made[0]);
    expect(vandelay.disk).toEqual(plain.disk);
    const exported = await vandelay.type(["vandelay"], "", piped);
    expect(exported).toEqual(await plain.type(["export"], "", piped));
    expect(exported.stdout).toBe(vandelay.disk.settings);
    // Nothing changed by exporting.
    expect(vandelay.disk).toEqual(plain.disk);
  });

  it("needs exactly one file", async () => {
    expect((await capture(["import"])).stderr).toContain("Name a file after it");
    expect((await capture(["import", "a", "b"])).stderr).toContain("one file at a time");
    expect((await capture(["vandelay", "a", "b"])).stderr).toContain('"vandelay" takes one file');
    expect((await capture(["export", "a"])).stderr).toContain("doesn't take arguments");
    expect((await capture(["import", "a", "--json"])).stderr).toContain("doesn't take --json");
  });
});

describe("--interactive", () => {
  const CLEAR = "\x1b[H\x1b[J";
  /** Presses these keys, and splits what was shown into what each of them led to. */
  async function press(argv: string[], keys: string[], overrides: Partial<Host> = {}) {
    const left = [...keys];
    const result = await capture([...argv, "-i"], {
      readKey: async () => {
        const key = left.shift();
        if (key === undefined) throw new CancelledError();
        return key;
      },
      ...overrides,
    });
    expect(left).toEqual([]);
    const [, ...screens] = result.stdout.split(CLEAR);
    return { ...result, screens };
  }
  const phrases = expectedPhrases({}, 12).map(({ passphrase }) => passphrase);
  const [first = "", second = ""] = phrases;

  it("shows another one with space, and prints the one that's kept", async () => {
    const { code, screens, stdout, stderr } = await press([], [" ", "\r"]);
    expect(code).toBe(EXIT.ok);
    expect(screens).toHaveLength(2);
    expect(screens[0]).toContain(`${first}\n`);
    expect(screens[1]).toContain(`${second}\n`);
    expect(stdout.endsWith(`${second}\n`)).toBe(true);
    expect(stderr).toContain("22 bits");
    expect(stderr).not.toContain(first);
  });

  it("runs on a screen of its own, and prints only after that's closed", async () => {
    const order: string[] = [];
    await press([], ["\r"], {
      fullScreen: async (body) => {
        order.push("open");
        const result = await body();
        order.push("close");
        return result;
      },
      stdout: (text) => {
        if (text === `${first}\n`) order.push("kept");
      },
    });
    expect(order).toEqual(["open", "close", "kept"]);
  });

  it.each([["q"], ["Q"], ["\x1b"]])("leaves nothing after %j", async (key) => {
    const { code, stderr, screens } = await press([], [key]);
    expect(code).toBe(EXIT.ok);
    expect(screens).toHaveLength(1);
    expect(stderr).toBe("");
  });

  it("has the name on top, as large as the terminal allows", async () => {
    const top = async (overrides: Partial<Host>) =>
      (await press([], ["q"], overrides)).screens[0]?.split(first)[0];
    expect(await top({})).toBe("\n   PASSTIVUS   Serenity now, breaches never.\n\n");
    expect(await top({ rows: 40 })).toMatch(/║[\s\S]*\n\n {2}Serenity now, breaches never\.\n\n$/);
    expect(await top({ rows: 40, columns: 50 })).toContain("PASSTIVUS");
    // On Festivus, the pole is enough.
    const pole = await top({ rows: 40, now: new Date(2026, 11, 23) });
    expect(pole).toMatch(/\|\|[\s\S]*Happy Festivus!/);
    expect(pole).not.toMatch(/║|PASSTIVUS/);
  });

  it("says what choosing a favorite costs, and when it's enough", async () => {
    const { screens } = await press([], [...Array<string>(10).fill(" "), "q"]);
    expect(screens[0]).not.toContain("favorite");
    expect(screens[1]).toContain("Picking a favorite of these 2 can cost up to 1.0 bits.");
    expect(screens[9]).not.toContain("Serenity now! ");
    expect(screens[10]).toContain("Serenity now! ");
    expect(screens[10]).toContain("favorite of these 11 can cost up to 3.5 bits.");
  });

  it("copies with c, and goes on if that fails", async () => {
    const good = await press([], [" ", "c", "q"]);
    expect(good.copied).toEqual([second]);
    expect(good.screens[2]).toContain("It's cleared in 30 seconds");
    const bad = await press([], ["c", "q"], {
      copy: async () => {
        throw new ClipboardError("Couldn't copy");
      },
    });
    expect(bad.code).toBe(EXIT.ok);
    expect(bad.screens[1]).toContain("Couldn't copy");
  });

  it("masks with m, credit included, until it's pressed again", async () => {
    const { screens } = await press([], ["m", " ", "y", "q"]);
    expect(screens[0]).toContain("m: mask");
    for (const screen of screens.slice(1, 3)) {
      expect(screen).toContain("yada yada yada\n");
      expect(screen).toContain("m: show");
      expect(screen).not.toContain(" — ");
    }
    expect(screens[3]).toContain(`${second}\n`);
  });

  it("starts masked with --mask, and doesn't print it by accident", async () => {
    const { screens, stdout, copied } = await press(["--mask"], ["\r", "c", "q"]);
    expect(screens[1]).toContain("Keeping it would show it.");
    expect(copied).toEqual([first]);
    expect(stdout).not.toContain(first);
  });

  it("rehearses with r, and comes back however that ends", async () => {
    const good = await press([], ["r", "q"], { readPassword: async () => first });
    expect(good.screens.at(-1)).toContain("That's 5 out of 5.");
    const cancelled = await press([], ["r", "q"], {
      readPassword: () => Promise.reject(new CancelledError()),
    });
    expect(cancelled.code).toBe(EXIT.ok);
    expect(cancelled.screens.at(-1)).toContain(`${first}\n`);
  });

  it("looks one up with o, but only with --out-there, and only when asked", async () => {
    const asked: string[] = [];
    const leakedHashes = async (start: string) => {
      asked.push(start);
      if (asked.length > 1) throw new LookupError("took too long to answer");
      return `${"0".repeat(35)}:0`;
    };
    const { screens } = await press(["--out-there"], [" ", "o", " ", "o", "q"], { leakedHashes });
    expect(asked).toHaveLength(2);
    expect(screens).toHaveLength(7);
    expect(screens[0]).toContain("o: out there?");
    expect(screens[1]).not.toContain("Have I Been Pwned");
    expect(screens[2]).toContain("Looking it up…");
    expect(screens[3]).toContain("It isn't in any breach that Have I Been Pwned knows of.");
    expect(screens[3]).not.toContain("Looking it up…");
    expect(screens[4]).not.toMatch(/Have I Been Pwned|characters of its hash/);
    expect(screens[5]).toContain("Looking it up…");
    expect(screens[6]).toContain("Couldn't look anything up: Have I Been Pwned took too long");
    // Without the option, going online would throw.
    const without = await press([], ["o", "q"]);
    expect(without.screens[0]).not.toContain("out there");
    expect(without.screens[1]).toBe(without.screens[0]);
  });

  it("goes on saying what a lookup found, and still does once it's kept", async () => {
    const hash = createHash("sha1").update(first).digest("hex").toUpperCase();
    let asked = 0;
    const answer = (times: number) => async () => {
      asked++;
      return `${hash.slice(5)}:${times}`;
    };
    const warning = "Warning: this one has leaked (seen 12 times). Don't use it.";
    const leaked = await press(["--out-there"], ["o", "m", "m", "c", "o", "\r"], {
      leakedHashes: answer(12),
    });
    for (const screen of leaked.screens.slice(2)) expect(screen).toContain(warning);
    expect(leaked.stderr).toContain(warning);
    expect(leaked.stdout.endsWith(`${first}\n`)).toBe(true);
    expect(asked).toBe(1); // It has the answer already.

    const cost = "Anyone who sees them has about 2 bits left to guess.";
    const clean = await press(["--out-there"], ["o", "\r"], { leakedHashes: answer(0) });
    expect(clean.stderr).toContain(`That sent 5 characters of its hash.\n  ${cost}\n`);
    // Another one hasn't been looked up.
    const another = await press(["--out-there"], ["o", " ", "\r"], { leakedHashes: answer(12) });
    expect(another.stderr).not.toMatch(/leaked|characters of its hash/);
  });

  it("says what a lookup may have cost when it fails or is called off", async () => {
    const cost =
      "Trying to look it up may have sent 5 characters of its hash.\n" +
      "  Anyone who sees them has about 2 bits left to guess.\n";
    const leakedHashes = () => Promise.reject(new LookupError("took too long to answer"));
    const failed = await press(["--out-there"], ["o", "\r"], { leakedHashes });
    expect(failed.screens.at(-1)).toContain(cost);
    expect(failed.stderr).toContain(cost);
    const undisturbed = () => Promise.reject(new CancelledError());
    const cancelled = await press(["--out-there"], ["o", "\r"], { undisturbed });
    expect(cancelled.code).toBe(EXIT.ok);
    expect(cancelled.stderr).toContain(cost);
    expect(cancelled.screens.at(-1)).not.toContain("Couldn't look");
  });

  it("ignores other keys", async () => {
    const { screens } = await press([], ["x", "\x1b[A", "q"]);
    expect(new Set(screens).size).toBe(1);
  });

  it("works for words, and with the warnings from --force", async () => {
    const { screens } = await press(["words", "-w", "1", "--force"], ["q"]);
    expect(screens[0]).toContain(expectedWords({ words: 1, force: true }));
    expect(screens[0]).toContain("  Warning: ");
  });

  it.each([
    [[], 24],
    [["--explain"], 24],
    [["--explain", "--lines", "2", "--length", "4-6"], 24],
    [["--explain", "--lines", "8", "--famous", "--mask"], 24],
    [["--explain", "--lines", "8", "--no-tinsel"], 24],
    [["--explain"], 10],
  ])("keeps the passphrase on the screen with %j in %i rows", async (argv, rows) => {
    const columns = 80;
    const keys = [...Array<string>(10).fill(" "), "c", "q"];
    for (const now of [new Date(2026, 5, 1), new Date(2026, 11, 23)]) {
      const { screens } = await press(argv, keys, { rows, columns, now });
      for (const screen of screens) {
        expect(rowsOf(screen, { ...fakeHost().host, columns })).toBeLessThanOrEqual(rows);
        expect(screen).toMatch(/^(someone|nobody|[a-z]+ zz|yada|\*\*\*) /m);
        expect(screen).toContain("space: another");
      }
      expect(screens.at(-1)).toContain("Copied it to the clipboard.");
    }
  });

  it("goes by the size that the terminal has now", async () => {
    for (const argv of [["-i"], ["-i", "--no-tinsel"]]) {
      let columns = 100;
      const widths: number[] = [];
      const { host } = fakeHost({
        stdout: (text) => {
          widths.push(Math.max(...text.split("\n").map(({ length }) => length)));
        },
        readKey: async () => {
          if (columns < 100) return "q";
          columns = 50;
          return " ";
        },
      });
      Object.defineProperty(host, "columns", { get: () => columns });
      await run(argv, host);
      const [before = 0, after = 0] = widths.filter((width) => width > 10);
      expect(before).toBeGreaterThan(50);
      expect(after).toBeLessThanOrEqual(50);
    }
  });

  it("is cancelled by Ctrl+C", async () => {
    expect(await press([], [])).toMatchObject({
      code: EXIT.error,
      stderr: "passtivus: cancelled. Get out!\n",
    });
  });

  it.each([
    [["--copy"], {}, "press c instead"],
    [["--count", "2"], {}, "--count doesn't go with it"],
    [["--json"], {}, "--json doesn't go with it"],
    [[], { interactive: false }, "needs a terminal"],
    [[], { keyboard: false }, "needs a terminal"],
  ])("can't be used with %j and %j", async (argv, overrides, message) => {
    const { code, stdout, stderr } = await capture(["-i", ...argv], overrides);
    expect(code).toBe(EXIT.error);
    expect(stdout).toBe("");
    expect(stderr).toContain(message);
  });
});

describe("words", () => {
  it("prints one 72-bit passphrase", async () => {
    const result = await words();
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toBe(expectedWords());
    expect(result.stdout.trim().split("-")).toHaveLength(6);
    expect(result.stderr).toMatch(/ 72 bits · Spongeworthy \(strong\)\n\n$/);
  });

  it("answers to gen as well", async () => {
    expect(await capture(["gen"])).toEqual(await words());
  });

  it.each<[string[], WordsOptions]>([
    [["--words", "5"], { words: 5 }],
    [["-w", "5"], { words: 5 }],
    [["--bits", "90"], { bits: 90 }],
    [["-b", "44.5"], { bits: 44.5 }],
    [["--canon", "2"], { canon: 2 }],
    [["--digits", "2"], { digits: 2 }],
    [["--symbols", "3"], { symbols: 3 }],
    [["--symbols", "3", "--symbol-set", "#"], { symbols: 3, symbolSet: "#" }],
    [["--caps", "2"], { caps: 2 }],
    [["--digits", "2", "--place", "random"], { digits: 2, place: "random" }],
    [["--sep", " "], { separator: " " }],
    [["-s", ""], { separator: "" }],
    [["--sep=--"], { separator: "--" }],
    [["-w", "1", "--force"], { words: 1, force: true }],
  ])("passes %j to the generator", async (argv, options) => {
    const result = await words(argv);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toBe(expectedWords(options));
  });

  it("makes as many as asked, and says the strength is for each", async () => {
    const result = await words(["-n", "3"]);
    expect(result.stdout).toBe(expectedWords({}, 3));
    expect(result.stderr).toContain("72 bits each");
  });

  it("draws from the script wordlist, and from the canon list when asked", async () => {
    const split = async (argv: string[]) => (await words(argv, piped)).stdout.trim().split("-");
    for (const word of await split(["-w", "64"])) expect(SCRIPT.words).toContain(word);
    for (const word of await split(["-w", "64", "--canon", "64"])) {
      expect(CANON.words).toContain(word);
    }
  });
});

describe("every mode", () => {
  it("never puts a passphrase on stderr", async () => {
    for (const argv of [[], ["--explain"], ["--copy"], ["--json"], ["--digits", "1", "--force"]]) {
      const digits = argv.includes("--digits") ? { digits: 1, force: true } : {};
      expect((await words(argv)).stderr).not.toContain(expectedWords(digits).trim());
      expect((await capture(argv)).stderr).not.toContain(expectedPhrase(digits).trim());
    }
  });
});

describe("color", () => {
  const untag = (text: string) =>
    text.replace(/<\/?(bold|dim|inverse|red|yellow|green|cyan|magenta| )+>/g, "");

  it("tells what's random apart, and says how strong it is", async () => {
    const { stdout, stderr } = await capture([], { style: marked });
    expect(stdout).toMatch(
      /^(<bold>[a-z]+<\/bold> ){5}<bold magenta>\d\d[^\w\s]<\/bold magenta>\n$/,
    );
    expect(stderr).toContain("<dim>Serenity now, breaches never.</dim>\n");
    expect(stderr).toMatch(/ {2}<dim>— \w+, "The \w+" \(S99E0\d\)<\/dim>\n/);
    expect(stderr).toContain("<bold>22 bits</bold> · <yellow>Shrinkage (weak)</yellow>\n");
    expect(stderr).toContain("use: <cyan>passtivus big-salad</cyan>\n");
  });

  it("changes nothing but the looks", async () => {
    for (const argv of [
      ["-n", "3"],
      ["--explain", "--lines", "2", "--length", "4-6"],
      ["words", "--copy", "--mask"],
      ["words", "-w", "1"],
      ["words", "-w", "1", "--force", "--sep", ""],
      ["pools"],
      ["check"],
      ["import", "x"],
      ["wrods"],
      ["--help"],
    ]) {
      const [plain, painted] = [await capture(argv), await capture(argv, { style: marked })];
      expect(painted.stdout + painted.stderr).not.toBe(plain.stdout + plain.stderr);
      expect({ ...painted, stdout: untag(painted.stdout), stderr: untag(painted.stderr) }).toEqual(
        plain,
      );
    }
  });

  it("points out mistakes", async () => {
    expect((await capture(["wrods"], { style: marked })).stderr).toMatch(
      /^<bold red>passtivus:<\/bold red> unknown/,
    );
    const { stderr } = await words(["-w", "1"], { style: marked });
    expect(stderr).toMatch(/^\n {2}<bold red>NO PASSPHRASE FOR YOU! .*<\/bold red>\n\n<bold red>/);
  });

  it("makes the help easier to scan", async () => {
    const { stdout } = await capture(["--help"], { style: marked });
    for (const title of ["Usage", "Phrases", "Phrases and words", "Words", "Strength", "Output"]) {
      expect(stdout).toContain(`\n<bold cyan>${title}</bold cyan>\n`);
    }
    for (const [name, option] of Object.entries(OPTIONS)) {
      if (PLAIN.includes(name)) continue; // next to the name from the show
      const usage = "short" in option ? `-${option.short}, --${name}` : `--${name}`;
      expect(stdout).toMatch(new RegExp(`^ +<cyan>${usage}( <[^>]+>)?</cyan>( |$)`, "m"));
    }
    expect(stdout).toContain("<dim>(default 1)</dim>");
    const usage = stdout.split("\n").filter((line) => /^ {2}\S*passtivus/.test(line));
    expect(usage).toHaveLength(10);
    for (const line of usage) expect(line).toMatch(/^ {2}<cyan>passtivus[^/]*<\/cyan> {2,}\S/);
    // No color runs from one line into the next.
    for (const line of stdout.split("\n")) {
      expect(line.match(/<(bold |bold|cyan|dim)+>/g)?.length ?? 0).toBe(
        line.match(/<\/(bold |bold|cyan|dim)+>/g)?.length ?? 0,
      );
    }
  });
});

describe("a terminal just wide enough to draw in", () => {
  /** The narrowest one that has a meter. */
  const columns = Array.from({ length: 200 }, (_, i) => i + 1).find((width) =>
    hasRoomToDraw(true, { ...fakeHost().host, columns: width }),
  ) as number;

  it("fits the countdown on one line", async () => {
    const lines: string[] = [];
    const countdown = async (width: number) => {
      lines.length = 0;
      await capture(["rehearse"], {
        columns: width,
        readPassword: async () => "wetsuit-gnome-iron",
        redraw: (line) => {
          lines.push(line);
        },
        pause: async (_ms, tick) => tick?.(10),
      });
    };
    await countdown(columns);
    expect(lines).not.toEqual([]);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(columns);
    await countdown(columns - 1);
    expect(lines).toEqual([]);
  });

  it("keeps every bar next to its text", async () => {
    const { stdout } = await capture(["pools"], { columns });
    const { stderr } = await capture(["--explain", "--lines", "2", "--length", "4-6"], { columns });
    const rows = `${stdout}${stderr}`.split("\n").filter((line) => line.includes("█"));
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) expect(row).toMatch(/\d bits/);
    expect(stderr).toMatch(/█ +up to 3 sets of lines can read the same$/m);
  });
});

describe("a narrow terminal", () => {
  it("wraps the text and leaves out the bars, but never breaks a passphrase", async () => {
    for (const argv of [
      ["--explain", "--lines", "3"],
      ["words", "-w", "9"],
      ["check"],
      ["wrods"],
    ]) {
      const { stdout, stderr } = await capture(argv, { columns: 40 });
      const passphrase = argv[0] === "check" ? "" : stdout;
      expect(passphrase.split("\n").length).toBeLessThanOrEqual(2);
      const text = argv[0] === "check" ? stdout : stderr;
      for (const line of text.split("\n")) expect(line.length).toBeLessThanOrEqual(40);
      expect(text).not.toMatch(/[█░]/);
    }
  });
});

describe("piped output", () => {
  it("is passphrases and nothing else", async () => {
    expect(await words(["-n", "2"], piped)).toEqual({
      code: EXIT.ok,
      stdout: expectedWords({}, 2),
      stderr: "",
      copied: [],
    });
  });

  it("still warns about a forced result", async () => {
    const result = await words(["-w", "1", "--force"], piped);
    expect(result.stdout).toBe(expectedWords({ words: 1, force: true }));
    expect(result.stderr).toBe("Warning: below the 20-bit minimum, so this is easy to guess.\n");
  });

  it("shows the breakdown on stderr when asked", async () => {
    const result = await words(["--explain"], piped);
    expect(result.stdout).toBe(expectedWords());
    expect(result.stderr).toContain("72 bits · strong\n");
    expect(result.stderr).toContain("72.0 bits  6 random words, each 1 of 4,096");
  });
});

describe("a result below the floor", () => {
  it("is refused with exit code 2 and no passphrase", async () => {
    const result = await words(["-w", "1"]);
    expect(result.code).toBe(EXIT.refused);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("NO PASSPHRASE FOR YOU!");
    expect(result.stderr).toContain(
      "only 12 bits; the minimum is 20. Use more words, digits or symbols, or --force",
    );
  });

  it("is refused in plain words when piped or without tinsel", async () => {
    for (const result of [
      await words(["-w", "1"], piped),
      await words(["-w", "1", "--no-tinsel"]),
    ]) {
      expect(result.code).toBe(EXIT.refused);
      expect(result.stderr).toMatch(/^passtivus: That's only 12 bits;.*\n$/);
    }
  });

  it("comes with a warning when forced", async () => {
    const result = await words(["-w", "1", "--force"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stderr).toContain("12 bits · too weak\n");
    expect(result.stderr).toContain("Warning: below the 20-bit minimum");
  });
});

describe("--json", () => {
  it("prints one document, with the same numbers as the text", async () => {
    const result = await words(["--json", "-n", "2", "--digits", "2"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stderr).toBe("");
    const [first, second] = expectedWords({ digits: 2 }, 2).trim().split("\n");
    expect(JSON.parse(result.stdout)).toEqual({
      mode: "words",
      bits: 78, // 78.64, rounded down
      tier: "strong",
      belowFloor: false,
      parts: [
        { kind: "words", label: "6 random words, each 1 of 4,096", bits: 72 },
        { kind: "digits", label: "2 random digits, each 1 of 10", bits: 6.6 },
      ],
      results: [{ passphrase: first }, { passphrase: second }],
    });
  });

  it("marks a forced result, and still warns", async () => {
    const result = await words(["--json", "-w", "1", "--force"]);
    expect(JSON.parse(result.stdout)).toMatchObject({ bits: 12, belowFloor: true });
    expect(result.stderr).toContain("Warning");
  });

  it("can't be combined with --copy", async () => {
    const result = await words(["--json", "--copy"]);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "", copied: [] });
  });
});

describe("--explain", () => {
  it("lists each part, rounded down", async () => {
    const { stderr } = await words(
      "-w 5 --digits 2 --symbols 1 --place random --explain".split(" "),
    );
    expect(stderr).toContain("The Feats of Strength");
    // Each bar starts where the one above it ends.
    expect(stderr).toContain(
      [
        "  60.0 bits  ████████████████      5 random words, each 1 of 4,096",
        "   6.6 bits                  █     2 random digits, each 1 of 10",
        "   3.3 bits                   █    1 random symbol, 1 of 10",
        "   7.3 bits                    ██  random spots for them", // log2(168) = 7.39
      ].join("\n"),
    );
    expect(stderr).toContain("77 bits · ");
  });

  it("copes with parts that are worth nothing", async () => {
    const read = (name: string) =>
      name === "credits" ? CREDITS : [["someone alphabetized the garden gnomes", 0, 0, 1]];
    const bare = ["--digits", "0", "--symbols", "0", "--force", "--explain"];
    const { code, stderr } = await capture(bare, { shelf: fakeShelf(read) });
    expect(code).toBe(EXIT.ok);
    expect(stderr).toContain("  0 bits · too weak\n");
    expect(stderr).toMatch(/^ {2}0\.0 bits {2}█ {21}1 random line, 1 of 1$/m);
  });

  it("says what picking a favorite costs, rounded up", async () => {
    const several = await words(["--explain", "-n", "5"]);
    expect(several.stderr).toContain("up to 2.4 bits"); // log2(5) = 2.32
    expect((await words(["--explain"])).stderr).not.toContain("favorite");
  });
});

describe("--copy", () => {
  it("copies instead of printing", async () => {
    const result = await words(["--copy"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.copied).toEqual([expectedWords().trim()]);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Giddy-up! Copied it to the clipboard");
    expect(result.stderr).toContain("72 bits");
  });

  it("copies several, one per line", async () => {
    const result = await words(["--copy", "-n", "3"]);
    expect(result.copied).toEqual([expectedWords({}, 3).trimEnd()]);
    expect(result.stderr).toContain("Copied all 3");
  });

  it("says when it's cleared, or that it isn't", async () => {
    expect((await capture(["--copy"])).stderr).toContain(
      "Copied it to the clipboard.\n    It's cleared in 30 seconds, unless you copy something else",
    );
    expect((await capture(["--copy"], { copy: async () => undefined })).stderr).toContain(
      "Copied it to the clipboard.\n    It stays there until you copy something else.\n",
    );
  });

  it("reports a failure without printing the passphrase", async () => {
    const copy = async () => {
      throw new ClipboardError("Couldn't copy");
    };
    expect(await capture(["--copy"], { copy })).toEqual({
      code: EXIT.error,
      stdout: "",
      stderr: "passtivus: Couldn't copy\n",
      copied: [],
    });
  });
});

describe("tinsel", () => {
  const FESTIVUS = new Date(2026, 11, 23);
  /**
   * Everything any egg can say, except what the festivus command prints, and "yada", which
   * is in the help text as an option.
   */
  const jokes = (now: Date) => {
    const events: EggEvent[] = [
      { type: "start", now },
      { type: "help" },
      { type: "tinsel-help" },
      { type: "result", tier: "weak" },
      { type: "result", tier: "strong" },
      { type: "refused" },
      { type: "explain" },
      { type: "copied" },
      { type: "asked", bits: 100 },
      { type: "credit", episode: "S09E10" },
      { type: "close-talker" },
      { type: "low-talker" },
      { type: "no-double-dip" },
      { type: "regift" },
      { type: "leaked" },
      { type: "famous" },
      { type: "grievances" },
      { type: "mistyped" },
    ];
    return EGGS.flatMap((egg) => events.flatMap((event) => egg.react(event) ?? []));
  };
  const commands = [
    [],
    ["regift"],
    ["--famous", "--force"],
    ["words"],
    ["words", "--explain"],
    ["words", "--copy", "--yada"],
    ["words", "--close-talker", "--no-double-dip", "--bits", "100"],
    ["--low-talker"],
    ["words", "-w", "1"],
    ["pools"],
    ["check"],
    ["rehearse"],
    ["import", "x"],
    ["export"],
    ["wrods"],
    ["--nope"],
    ["check", "--nope"],
    ["--help"],
  ];

  /** A style, as `tags` shows it, or anything that's drawn. */
  const DECORATED = /<\/|[█▌░✓✗●○╩]/;

  it("shows the banner of the day", async () => {
    const banner = jokes(new Date(2026, 5, 1))[0] as string;
    expect((await capture([])).stderr).toMatch(new RegExp(`^\n  ${banner}\n\n`));
  });

  it("puts up the pole on December 23", async () => {
    expect((await capture([], { now: FESTIVUS })).stderr).toContain("Happy Festivus!");
  });

  it.each([new Date(2026, 5, 1), FESTIVUS])(
    "is gone with --no-tinsel, with the color and the graphics",
    async (now) => {
      for (const argv of commands) {
        const { stdout, stderr } = await capture([...argv, "--no-tinsel"], { now, style: marked });
        for (const joke of jokes(now)) expect(stdout + stderr).not.toContain(joke);
        expect(stdout + stderr).not.toMatch(DECORATED);
      }
    },
  );

  it("is gone with a saved setting, unless --defaults leaves that out", async () => {
    const settingsFile = { path: "x", read: () => '{ "no-tinsel": true }', write: () => {} };
    for (const argv of [["words"], ["--nope"]]) {
      const saved = await capture(argv, { settingsFile, style: marked });
      expect(saved.stdout + saved.stderr).not.toMatch(DECORATED);
      const { stdout, stderr } = await capture([...argv, "--defaults"], {
        settingsFile,
        style: marked,
      });
      expect(stdout + stderr).toMatch(DECORATED);
    }
  });

  it("is gone when piped, with the color and the graphics", async () => {
    for (const argv of commands) {
      const { stdout, stderr } = await capture(argv, { ...piped, now: FESTIVUS, style: marked });
      for (const joke of jokes(FESTIVUS)) expect(stdout + stderr).not.toContain(joke);
      expect(stdout + stderr).not.toMatch(DECORATED);
    }
  });

  it("changes neither the passphrase nor the exit code", async () => {
    // These are text, with no passphrase.
    const text = ["--help", "check", "pools", "import"];
    for (const argv of commands.filter(([name = ""]) => !text.includes(name))) {
      const plain = await capture([...argv, "--no-tinsel"], { now: FESTIVUS });
      const festive = await capture(argv, { now: FESTIVUS });
      expect([plain.stdout, plain.code]).toEqual([festive.stdout, festive.code]);
    }
  });

  it("shows the pole on request, always: it has no tinsel", async () => {
    const pole = await capture(["festivus"]);
    expect(pole.code).toBe(EXIT.ok);
    expect(pole.stdout).toContain("||");
    expect((await capture(["festivus", "--no-tinsel"])).stdout).toBe(pole.stdout);
    // In a pipe it only loses the margin.
    expect((await capture(["festivus"], piped)).stdout).toBe(
      pole.stdout.replace(/^\n|\n$/g, "").replace(/^ {2}/gm, ""),
    );
  });
});

describe("the show's names", () => {
  /** What tells them apart: the jokes that go by the name, and nothing else. */
  const JOKES = /^ {2}(Close talker|Low talker|No double-dipping):.*\n/gm;

  it.each<[string[], string[]]>([
    [["airing"], ["check"]],
    [["big-salad"], ["words"]],
    [
      ["big-salad", "-w", "7", "--json"],
      ["gen", "-w", "7", "--json"],
    ],
    [["library-card"], ["fetch-lines"]],
    [["understudy"], ["rehearse"]],
    [["bookman"], ["pools"]],
    [
      ["bookman", "--json"],
      ["pools", "--json"],
    ],
    [["vandelay"], ["export"]],
    [
      ["airing", "--json"],
      ["check", "--json"],
    ],
    [
      ["regift", "--no-tinsel", "--copy"],
      ["phrase", "--no-tinsel", "--copy"],
    ],
    [
      ["words", "--feats-of-strength"],
      ["words", "--explain"],
    ],
    [
      ["words", "--close-talker"],
      ["words", "--sep", ""],
    ],
    [["--low-talker"], ["--lowercase"]],
    [
      ["words", "--no-double-dip"],
      ["words", "--no-repeats"],
    ],
    [
      ["words", "--copy", "--yada"],
      ["words", "--copy", "--mask"],
    ],
  ])("do the same as the plain ones: %j and %j", async (show, plain) => {
    const [one, other] = await Promise.all(
      [show, plain].map(async (argv) => {
        const result = await capture(argv);
        // The joke is a section of its own, so its blank line goes too.
        const stderr = result.stderr.replace(JOKES, "").replace(/\n{2,}/g, "\n");
        return { ...result, stderr };
      }),
    );
    expect(one).toEqual(other);
    expect(one?.code).toBe(EXIT.ok);
  });

  it("come first in the help, with the plain one next to them", async () => {
    const { stdout } = await capture(["--help"], piped);
    const entries = stdout.split(/\n(?= {2}passtivus| {2}-| {6}--|\n)/);
    for (const [show, plain] of [
      ["passtivus regift [options] ", "phrase"],
      ["passtivus airing ", "check"],
      ["passtivus big-salad [options] ", "words, gen"],
      ["passtivus library-card ", "fetch-lines"],
      ["passtivus understudy ", "rehearse"],
      ["passtivus bookman ", "pools"],
      ["passtivus vandelay <file> ", "import"],
      ["passtivus vandelay  ", "export"],
      ["--yada ", "--mask"],
      ["--feats-of-strength\n", "--explain"],
      ["--close-talker ", '--sep ""'],
      ["--low-talker ", "--lowercase"],
      ["--no-double-dip ", "--no-repeats"],
      ["--out-there ", "--breach-check"],
    ] as const) {
      const entry = entries.find((text) => text.trimStart().startsWith(show));
      expect(entry, show).toContain(`(or: ${plain})`);
    }
    expect(stdout).not.toMatch(/^ +passtivus (phrase|words|check|rehearse|pools|import|export)/m);
    for (const name of PLAIN) expect(stdout).not.toMatch(new RegExp(`^ +--${name}\\b`, "m"));
  });
});

describe("--help and --version", () => {
  it("prints help on stdout", async () => {
    const result = await capture(["--help"]);
    expect(result).toMatchObject({ code: EXIT.ok, stderr: "" });
    expect(result.stdout).toContain("\n\n  What's the deal with passphrases?\n");
    expect(result.stdout).toContain("Passphrases for the rest of us!");
    expect(await capture(["-h"])).toEqual(result);
  });

  it("mentions every option, and fits in 80 columns", async () => {
    const { stdout } = await capture(["--help"]);
    for (const [name, option] of Object.entries(OPTIONS)) {
      expect(stdout).toContain("short" in option ? `-${option.short}, --${name}` : `--${name}`);
    }
    for (const line of stdout.split("\n")) expect(line.length).toBeLessThanOrEqual(80);
  });

  it("prints the version", async () => {
    const result = { code: EXIT.ok, stdout: "1.2.3\n", stderr: "", copied: [] };
    expect(await capture(["--version"])).toEqual(result);
    expect(await capture(["-v"])).toEqual(result);
  });
});

describe("mistakes", () => {
  it.each([
    [["--nope"], "Unknown option '--nope'. Try --help."],
    [["serenity"], 'unknown command "serenity". Try --help.'],
    [["words", "5"], `"words" doesn't take arguments, but got "5"`],
    [["phrase", "5"], `"phrase" doesn't take arguments, but got "5"`],
    [["words", "--words", "many"], "Words must be a whole number from 1 to 64"],
    [["words", "--words", ""], "Words must be a whole number from 1 to 64"],
    [["words", "--words", "0x5"], "Words must be a whole number from 1 to 64"],
    [["words", "--words", "5.5"], "Words must be a whole number from 1 to 64"],
    [["words", "--words=-5"], "Words must be a whole number from 1 to 64"],
    [["words", "--words"], "argument missing. Try --help."],
    [["--sep", "--copy"], "use '--sep=-XYZ'. Try --help."],
    [["--count", "0"], "Count must be a whole number from 1 to 1000"],
    [["--count", "1001"], "Count must be a whole number from 1 to 1000"],
    [["--bits", "lots"], "must be a number of bits above 0"],
    [["--bits", "9999"], "out of reach"],
    [["words", "--bits", "9999"], "out of reach"],
    [["--digits", "x"], "Digits must be a whole number"],
    [["words", "--digits", "x", "--place", "end"], "Digits must be a whole number"],
    [["words", "--symbols", "x", "--symbol-set", "#"], "Symbols must be a whole number"],
    [["words", "--digits", "1", "--place", "middle"], `Place must be "end" or "random"`],
    [["--place", "middle"], `Place must be "end" or "random"`],
    [["words", "--canon", "x"], "Canon words must be a whole number"],
    [["words", "--canon", "4", "--words", "3"], "Can't pick 4 canon words"],
    [["--sep", "x"], "separator can't contain letters"],
    [["words", "--symbol-set", "#"], "--symbol-set needs --symbols"],
    [["--symbol-set", "#", "--symbols", "0"], "--symbol-set needs --symbols"],
    [["words", "--place", "random"], "--place needs --digits or --symbols"],
    [["--place", "random", "--digits", "0", "--symbols", "0"], "--place needs --digits or"],
    [["--lines", "0"], "Lines must be a whole number from 1 to 8"],
    [["--lines", "two"], "Lines must be a whole number from 1 to 8"],
    [["--length", "1"], "Length must be from 2 to 12 words, or a range such as 4-6"],
    [["--length", "13"], "Length must be from 2 to 12"],
    [["--length", "6-4"], "Length must be from 2 to 12"],
    [["--length", "4-"], "Length must be from 2 to 12"],
    [["--length", "4.5"], "Length must be from 2 to 12"],
    [["--length", ""], "Length must be from 2 to 12"],
    [["--famous", "--length", "4"], "--length doesn't go with it"],
    [["--words", "5"], '--words only works with "passtivus big-salad"'],
    [["regift", "--canon", "1"], '--canon only works with "passtivus big-salad"'],
    [["words", "--lines", "2"], '--lines only works with "passtivus regift"'],
    [["words", "--length", "5"], '--length only works with "passtivus regift"'],
    [["gen", "--famous"], '--famous only works with "passtivus regift"'],
    [["festivus", "--count", "2"], `"festivus" doesn't take --count`],
    [["check", "--copy"], `"check" doesn't take --copy`],
    [["airing", "--copy"], `"airing" doesn't take --copy`],
    [["--mask"], "--mask hides most of the passphrase"],
    [["--yada"], "--yada hides most of the passphrase"],
    [["check", "--no-double-dip"], '--no-double-dip only works with "passtivus big-salad"'],
    [["--no-double-dip"], '--no-double-dip only works with "passtivus big-salad"'],
    [["pools", "--copy"], `"pools" doesn't take --copy`],
    [["--close-talker", "--sep", "-"], "--close-talker means --sep"],
    [["--low-talker", "--caps", "1"], "can't be all lowercase"],
    [["check", "--famous"], '--famous only works with "passtivus regift"'],
  ])("rejects %j as an error, with no output", async (argv, message) => {
    const result = await capture(argv);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "", copied: [] });
    expect(result.stderr).toContain(message);
  });

  it("suggests the command that was meant", async () => {
    const result = await capture(["wrods"]);
    expect(result.code).toBe(EXIT.error);
    expect(result.stderr).toBe(
      `passtivus: unknown command "wrods". Did you mean "words"? It's Moors, not Moops.\n`,
    );
    expect((await capture(["wrods"], piped)).stderr).toContain(`Did you mean "words"?\n`);
    expect((await capture(["phrases"], piped)).stderr).toContain(`Did you mean "phrase"?\n`);
    expect((await capture(["vandalay"], piped)).stderr).toContain(`Did you mean "vandelay"?\n`);
    expect((await capture(["bigsalad"], piped)).stderr).toContain(`Did you mean "big-salad"?\n`);
  });

  it("doesn't hide unexpected failures", async () => {
    const random = { getRandomValues: () => undefined };
    await expect(capture([], { random })).rejects.toThrow("random source looks broken");
    const read = () => {
      throw new Error("disk on fire");
    };
    await expect(capture([], { shelf: fakeShelf(read) })).rejects.toThrow("disk on fire");
  });
});
