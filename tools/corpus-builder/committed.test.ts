/** Checks the committed files against each other. CI has no transcripts, so it can't rebuild. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EDITION, readLock } from "../../packages/cli/src/library/edition.ts";
import { LONGEST, SHORTEST } from "../../packages/cli/src/library/line-pools.ts";
import { SOURCE, sha256 } from "../../packages/cli/src/library/source.ts";
import { MAX_LINE_WORDS, MIN_LINE_WORDS } from "../../packages/core/src/index.ts";
import { CHARACTER_WORDS } from "../../packages/core/src/words/characters.ts";
import { SCRIPT } from "../../packages/core/src/words/script.ts";
import { FEWEST_CHARACTER_WORDS } from "./character-words.ts";
import { readConfig } from "./config.ts";
import { CHARACTER_WORDS_FILE, SCRIPT_WORDS_FILE } from "./pools.ts";
import { SCRIPT_WORDS, wordFamily } from "./script-words.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const lock = readLock();
const config = readConfig();
const canon = new Set(config.canon);

describe("the committed script wordlist", () => {
  it("is what the last build made, from the pinned transcripts", () => {
    expect(lock.source).toBe(SOURCE.id);
    expect(lock.words[SCRIPT_WORDS_FILE]).toEqual({
      size: SCRIPT.size,
      sha256: sha256(read(SCRIPT_WORDS_FILE)),
    });
  });

  it("has exactly 4,096 words of 3 to 9 letters, for 12 bits each", () => {
    expect(SCRIPT.size).toBe(SCRIPT_WORDS);
    expect(Math.log2(SCRIPT.size)).toBe(12);
    expect(SCRIPT.words.filter((word) => !/^[a-z]{3,9}$/.test(word))).toEqual([]);
  });

  it("has no two forms of the same word", () => {
    expect(new Set(SCRIPT.words.map(wordFamily)).size).toBe(SCRIPT.size);
  });

  it("has nothing from the exclusion lists, in any form", () => {
    const { keptOut, misspelled, homophones, notWords } = config;
    const excluded = [...keptOut, ...misspelled, ...homophones, ...notWords].map(wordFamily);
    const families = new Set(excluded);
    const slipped = SCRIPT.words.filter(
      (word) => !canon.has(word) && families.has(wordFamily(word)),
    );
    expect(slipped).toEqual([]);
  });
});

describe("the committed character words", () => {
  it("are what the last build made", () => {
    expect(lock.words[CHARACTER_WORDS_FILE]).toEqual({
      size: CHARACTER_WORDS.size,
      sha256: sha256(read(CHARACTER_WORDS_FILE)),
    });
  });

  it("are script words, enough of them for each character", () => {
    const script = new Set(SCRIPT.words);
    expect([...CHARACTER_WORDS.keys()].slice(0, 4)).toEqual([
      "Jerry",
      "George",
      "Kramer",
      "Elaine",
    ]);
    for (const [name, { size, words }] of CHARACTER_WORDS) {
      expect(size, name).toBeGreaterThanOrEqual(FEWEST_CHARACTER_WORDS);
      expect(words.filter((word) => !script.has(word))).toEqual([]);
    }
  });
});

describe("the lines that library-card builds", () => {
  it("have the lengths that core picks from, the famous ones and the credits", () => {
    expect([SHORTEST, LONGEST]).toEqual([MIN_LINE_WORDS, MAX_LINE_WORDS]);
    const lengths = Array.from({ length: LONGEST - SHORTEST + 1 }, (_, i) => String(SHORTEST + i));
    expect(Object.keys(EDITION.lines).sort()).toEqual([...lengths, "credits", "famous"].sort());
  });

  it("are from the pinned transcripts, over HTTPS", () => {
    expect(EDITION.source).toBe(SOURCE);
    expect(new URL(SOURCE.baseUrl).protocol).toBe("https:");
    expect(SOURCE.baseUrl).toMatch(/\/[0-9a-f]{40}\/$/);
  });
});

describe("the exclusion lists", () => {
  it("don't rule out a canon word as offensive or misspelled", () => {
    const ruledOut = [...config.keptOut, ...config.misspelled].filter((word) => canon.has(word));
    expect(ruledOut).toEqual([]);
  });

  it("list every word once per file", () => {
    for (const name of ["common", "keptOut", "misspelled", "homophones", "notWords"] as const) {
      const words = config[name];
      expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([]);
    }
  });
});

describe("the famous lines", () => {
  it("number exactly 256, for 8 bits each", () => {
    expect(config.famous).toHaveLength(256);
  });
});
