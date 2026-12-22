import { CANON, EGGS, type EggEvent, planWords, SCRIPT, type WordsOptions } from "@passtivus/core";
import { describe, expect, it } from "vitest";
import { seeded } from "../../core/test/random-sources.ts";
import { fakeHost } from "../test/fake-host.ts";
import { EXIT, run } from "./cli.ts";
import { ClipboardError } from "./clipboard.ts";
import type { Host } from "./host.ts";
import { OPTIONS } from "./options.ts";

function capture(argv: string[], overrides: Partial<Host> = {}) {
  const { host, seen } = fakeHost(overrides);
  const code = run(argv, host);
  return { code, ...seen };
}

const piped = { interactive: false } as const;

/** What core makes with the same settings and the same random source. */
function expected(options: WordsOptions = {}, count = 1): string {
  const recipe = planWords(options);
  const random = seeded(7);
  return Array.from({ length: count }, () => `${recipe.generate(random)}\n`).join("");
}

describe("words", () => {
  it("prints one 72-bit passphrase by default", () => {
    const result = capture([]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toBe(expected());
    expect(result.stdout.trim().split("-")).toHaveLength(6);
    expect(result.stderr).toContain("72 bits · <green>Spongeworthy (strong)</green>");
  });

  it("answers to words and gen as well", () => {
    expect(capture(["words"])).toEqual(capture([]));
    expect(capture(["gen"])).toEqual(capture([]));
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
  ])("passes %j to the generator", (argv, options) => {
    const result = capture(argv);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toBe(expected(options));
  });

  it("makes as many as asked, and says the strength is for each", () => {
    const result = capture(["-n", "3"]);
    expect(result.stdout).toBe(expected({}, 3));
    expect(result.stderr).toContain("72 bits each");
  });

  it("never puts a passphrase on stderr", () => {
    for (const argv of [[], ["--explain"], ["--copy"], ["--json"], ["-w", "1", "--force"]]) {
      const { stderr } = capture(argv);
      const passphrase = expected(argv.includes("-w") ? { words: 1, force: true } : {}).trim();
      expect(stderr).not.toContain(passphrase);
    }
  });
});

describe("piped output", () => {
  it("is passphrases and nothing else", () => {
    expect(capture(["-n", "2"], piped)).toEqual({
      code: EXIT.ok,
      stdout: expected({}, 2),
      stderr: "",
      copied: [],
    });
  });

  it("still warns about a forced result", () => {
    const result = capture(["-w", "1", "--force"], piped);
    expect(result.stdout).toBe(expected({ words: 1, force: true }));
    expect(result.stderr).toBe("Warning: below the 20-bit minimum, so this is easy to guess.\n");
  });

  it("shows the breakdown on stderr when asked", () => {
    const result = capture(["--explain"], piped);
    expect(result.stdout).toBe(expected());
    expect(result.stderr).toContain("72 bits · strong\n");
    expect(result.stderr).toContain("72.0 bits  6 random words, each 1 of 4,096");
  });
});

describe("a result below the floor", () => {
  it("is refused with exit code 2 and no passphrase", () => {
    const result = capture(["-w", "1"]);
    expect(result.code).toBe(EXIT.refused);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("NO PASSPHRASE FOR YOU!");
    expect(result.stderr).toContain("only 12 bits; the minimum is 20");
  });

  it("is refused in plain words when piped or without tinsel", () => {
    for (const result of [capture(["-w", "1"], piped), capture(["-w", "1", "--no-tinsel"])]) {
      expect(result.code).toBe(EXIT.refused);
      expect(result.stderr).toMatch(/^passtivus: That's only 12 bits;.*\n$/);
    }
  });

  it("comes with a warning when forced", () => {
    const result = capture(["-w", "1", "--force"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stderr).toContain("12 bits · <red>too weak</red>");
    expect(result.stderr).toContain("Warning: below the 20-bit minimum");
  });
});

describe("--json", () => {
  it("prints one document, with the same numbers as the text", () => {
    const result = capture(["--json", "-n", "2", "--digits", "2"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stderr).toBe("");
    const [first, second] = expected({ digits: 2 }, 2).trim().split("\n");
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

  it("marks a forced result, and still warns", () => {
    const result = capture(["--json", "-w", "1", "--force"]);
    expect(JSON.parse(result.stdout)).toMatchObject({ bits: 12, belowFloor: true });
    expect(result.stderr).toContain("Warning");
  });

  it("can't be combined with --copy", () => {
    const result = capture(["--json", "--copy"]);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "", copied: [] });
  });
});

describe("--explain", () => {
  it("lists each part, rounded down", () => {
    const { stderr } = capture("-w 5 --digits 2 --symbols 1 --place random --explain".split(" "));
    expect(stderr).toContain("The Feats of Strength");
    expect(stderr).toContain("  60.0 bits  5 random words, each 1 of 4,096\n");
    expect(stderr).toContain("   6.6 bits  2 random digits, each 1 of 10\n");
    expect(stderr).toContain("   3.3 bits  1 random symbol, 1 of 10\n");
    expect(stderr).toContain("   7.3 bits  random spots for them\n"); // log2(168) = 7.39
    expect(stderr).toContain("77 bits · ");
  });

  it("has an alias", () => {
    expect(capture(["--feats-of-strength"])).toEqual(capture(["--explain"]));
  });

  it("says what picking a favorite costs, rounded up", () => {
    expect(capture(["--explain", "-n", "5"]).stderr).toContain("up to 2.4 bits"); // log2(5) = 2.32
    expect(capture(["--explain"]).stderr).not.toContain("favorite");
  });
});

describe("--copy", () => {
  it("copies instead of printing", () => {
    const result = capture(["--copy"]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.copied).toEqual([expected().trim()]);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Giddy-up! Copied it to the clipboard");
    expect(result.stderr).toContain("72 bits");
  });

  it("copies several, one per line", () => {
    const result = capture(["--copy", "-n", "3"]);
    expect(result.copied).toEqual([expected({}, 3).trimEnd()]);
    expect(result.stderr).toContain("Copied all 3");
  });

  it("reports a failure without printing the passphrase", () => {
    const copy = () => {
      throw new ClipboardError("Couldn't copy");
    };
    expect(capture(["--copy"], { copy })).toEqual({
      code: EXIT.error,
      stdout: "",
      stderr: "passtivus: Couldn't copy\n",
      copied: [],
    });
  });
});

describe("tinsel", () => {
  const FESTIVUS = new Date(2026, 11, 23);
  /** Everything any egg can say, except what the festivus command prints. */
  const jokes = (now: Date) => {
    const events: EggEvent[] = [
      { type: "start", now },
      { type: "help" },
      { type: "tinsel-help" },
      { type: "result", tier: "strong" },
      { type: "refused" },
      { type: "explain" },
      { type: "copied" },
      { type: "mistyped" },
    ];
    return EGGS.flatMap((egg) => events.flatMap((event) => egg.react(event) ?? []));
  };
  const commands = [[], ["--explain"], ["--copy"], ["-w", "1"], ["wrods"], ["--help"]];

  it("shows the banner of the day", () => {
    const banner = jokes(new Date(2026, 5, 1))[0] as string;
    expect(capture([]).stderr).toContain(`<dim>${banner}</dim>\n\n`);
  });

  it("puts up the pole on December 23", () => {
    expect(capture([], { now: FESTIVUS }).stderr).toContain("Happy Festivus!");
  });

  it.each([new Date(2026, 5, 1), FESTIVUS])("is gone with --no-tinsel, and color too", (now) => {
    for (const argv of commands) {
      const { stdout, stderr } = capture([...argv, "--no-tinsel"], { now });
      for (const joke of jokes(now)) expect(stdout + stderr).not.toContain(joke);
      expect(stdout + stderr).not.toMatch(/<(dim|red|yellow|green|cyan)>/);
    }
  });

  it("is gone when piped, and color too", () => {
    for (const argv of commands) {
      const { stdout, stderr } = capture(argv, { ...piped, now: FESTIVUS });
      for (const joke of jokes(FESTIVUS)) expect(stdout + stderr).not.toContain(joke);
      expect(stdout + stderr).not.toMatch(/<(dim|red|yellow|green|cyan)>/);
    }
  });

  it("changes neither the passphrase nor the exit code", () => {
    for (const argv of commands.filter((argv) => argv[0] !== "--help")) {
      const plain = capture([...argv, "--no-tinsel"], { now: FESTIVUS });
      const festive = capture(argv, { now: FESTIVUS });
      expect([plain.stdout, plain.code]).toEqual([festive.stdout, festive.code]);
    }
  });

  it("shows the pole on request, always: it has no tinsel", () => {
    const pole = capture(["festivus"]);
    expect(pole.code).toBe(EXIT.ok);
    expect(pole.stdout).toContain("||");
    expect(capture(["festivus", "--no-tinsel"]).stdout).toBe(pole.stdout);
    expect(capture(["festivus"], piped).stdout).toBe(pole.stdout);
  });
});

describe("--help and --version", () => {
  it("prints help on stdout", () => {
    const result = capture(["--help"]);
    expect(result).toMatchObject({ code: EXIT.ok, stderr: "" });
    expect(result.stdout).toMatch(/^What's the deal with passphrases\?\n/);
    expect(result.stdout).toContain("Passphrases for the rest of us!");
    expect(capture(["-h"])).toEqual(result);
  });

  it("mentions every option, and fits in 80 columns", () => {
    const { stdout } = capture(["--help"]);
    for (const [name, option] of Object.entries(OPTIONS)) {
      expect(stdout).toContain("short" in option ? `-${option.short}, --${name}` : `--${name}`);
    }
    for (const line of stdout.split("\n")) expect(line.length).toBeLessThanOrEqual(80);
  });

  it("prints the version", () => {
    const result = { code: EXIT.ok, stdout: "1.2.3\n", stderr: "", copied: [] };
    expect(capture(["--version"])).toEqual(result);
    expect(capture(["-v"])).toEqual(result);
  });
});

describe("mistakes", () => {
  it.each([
    [["--nope"], "Unknown option '--nope'. Try --help."],
    [["serenity"], 'unknown command "serenity". Try --help.'],
    [["words", "5"], `"words" doesn't take arguments, but got "5"`],
    [["--words", "many"], "Words must be a whole number from 1 to 64"],
    [["--words", ""], "Words must be a whole number from 1 to 64"],
    [["--words", "0x5"], "Words must be a whole number from 1 to 64"],
    [["--words", "5.5"], "Words must be a whole number from 1 to 64"],
    [["--words=-5"], "Words must be a whole number from 1 to 64"],
    [["--words"], "argument missing. Try --help."],
    [["--sep", "--copy"], "use '--sep=-XYZ'. Try --help."],
    [["--count", "0"], "Count must be a whole number from 1 to 1000"],
    [["--count", "1001"], "Count must be a whole number from 1 to 1000"],
    [["--bits", "lots"], "must be a number of bits above 0"],
    [["--bits", "9999"], "out of reach"],
    [["--digits", "x"], "Digits must be a whole number"],
    [["--digits", "x", "--place", "end"], "Digits must be a whole number"],
    [["--symbols", "x", "--symbol-set", "#"], "Symbols must be a whole number"],
    [["--digits", "1", "--place", "middle"], `Place must be "end" or "random"`],
    [["--canon", "x"], "Canon words must be a whole number"],
    [["--canon", "4", "--words", "3"], "Can't pick 4 canon words"],
    [["--sep", "x"], "separator can't contain letters"],
    [["--symbol-set", "#"], "--symbol-set needs --symbols"],
    [["--symbol-set", "#", "--symbols", "0"], "--symbol-set needs --symbols"],
    [["--place", "random"], "--place needs --digits or --symbols"],
  ])("rejects %j as an error, with no output", (argv, message) => {
    const result = capture(argv);
    expect(result).toMatchObject({ code: EXIT.error, stdout: "", copied: [] });
    expect(result.stderr).toContain(message);
  });

  it("suggests the command that was meant", () => {
    const result = capture(["wrods"]);
    expect(result.code).toBe(EXIT.error);
    expect(result.stderr).toBe(
      `passtivus: unknown command "wrods". Did you mean "words"? It's Moors, not Moops.\n`,
    );
    expect(capture(["wrods"], piped).stderr).toContain(`Did you mean "words"?\n`);
  });

  it("doesn't hide unexpected failures", () => {
    const random = { getRandomValues: () => undefined };
    expect(() => capture([], { random })).toThrow("random source looks broken");
  });
});

it("draws from the script wordlist, and from the canon list when asked", () => {
  const split = (argv: string[]) => capture(argv, piped).stdout.trim().split("-");
  for (const word of split(["-w", "64"])) expect(SCRIPT.words).toContain(word);
  for (const word of split(["-w", "64", "--canon", "64"])) expect(CANON.words).toContain(word);
});
