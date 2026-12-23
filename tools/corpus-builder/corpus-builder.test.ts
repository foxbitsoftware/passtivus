import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lineCheck, parsePointers } from "../../packages/cli/src/library/famous.ts";
import type { Speech } from "../../packages/cli/src/library/transcript.ts";
import { pickCharacterWords } from "./character-words.ts";
import type { BuildConfig } from "./config.ts";
import { buildPools, CHARACTER_WORDS_FILE, LINES_DIR, SCRIPT_WORDS_FILE } from "./pools.ts";
import { pickScriptWords, wordFamily } from "./script-words.ts";

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const SCRIPTS = fixture("sample-scripts.csv");
const EPISODES = fixture("sample-episodes.csv");
const SPLIT = { id: "S01E01", firstId: "S01E00", secondStartsAt: 4 };

const EPISODE = { id: "S01E02", title: "The Umbrella" };
/** Speeches by Alma, one per text. */
const say = (...texts: string[]): Speech[] =>
  texts.map((text, row) => ({ row, episode: EPISODE, character: "Alma", text }));

describe("script wordlist", () => {
  const rules = { canon: [], common: [], excluded: [] };
  const pick = (
    texts: string[],
    size: number,
    changes: Partial<Parameters<typeof pickScriptWords>[1]> = {},
  ) => pickScriptWords(say(...texts), { ...rules, ...changes }, size);

  it("prefers words from more episodes, then words said more often", () => {
    const [once, twice] = say("a trombone, a teapot, a teapot", "a ladder");
    const elsewhere = { ...(twice as Speech), episode: { id: "S01E03", title: "Other" } };
    const speeches = [once as Speech, twice as Speech, elsewhere];
    expect(pickScriptWords(speeches, rules, 1)).toEqual(["ladder"]);
    expect(pickScriptWords(speeches, rules, 2)).toEqual(["ladder", "teapot"]);
  });

  it("keeps one form of each word", () => {
    expect(pick(["a pretzel, pretzels, a lamp"], 2)).toEqual(["lamp", "pretzel"]);
  });

  it("skips names, contractions, clipped words, long words and noises", () => {
    const speech = "so Boris ain't goin' to the trombonist's extraordinary hmmm party";
    const common = ["the"];
    expect(pick([speech], 1, { common })).toEqual(["party"]);
    expect(() => pick([speech], 2, { common })).toThrow(/Only 1 of 2/);
  });

  it("leaves out every form of an excluded word, but only the common word itself", () => {
    const speech = "polished lamps, looking, look, ladder";
    expect(pick([speech], 3, { excluded: ["polish"], common: ["look"] })).toEqual([
      "ladder",
      "lamps",
      "looking",
    ]);
  });

  it("always includes canon words that are said, and only those", () => {
    const changes = { canon: ["boris", "zeppelin"], excluded: ["boris"] };
    expect(pick(["Boris has a lamp, a ladder"], 2, changes)).toContain("boris");
    expect(pick(["Boris has a lamp, a ladder"], 2, changes)).not.toContain("zeppelin");
  });

  it("refuses to come up short, which would weaken every passphrase", () => {
    expect(() => pick(["a lamp"], 2)).toThrow(/Only 1 of 2 script words qualify/);
  });

  it.each([
    "abuse abused abuses abusing",
    "walk walks walked walker walkers walking",
    "try tries tried trying",
    "happy happier happily happiest",
    "hop hopped hopping hops",
    "kiss kisses kissed kissing",
    "glass glasses",
    "butter buttered buttering",
    "use uses used user using",
    "agree agrees agreed agreeing",
    "free freed freeing",
    "need needs needed",
    "serious seriously",
    "obvious obviously",
    "focus focused focusing",
    "bonus bonuses",
    "menu menus",
    "lie lied lies",
  ])("sees one word family in: %s", (forms) => {
    expect(new Set(forms.split(" ").map(wordFamily)).size).toBe(1);
  });

  it("tells unrelated words apart", () => {
    const words = ["lamp", "ladder", "yes", "this", "gas", "string", "king", "teapot"];
    expect(new Set(words.map(wordFamily)).size).toBe(words.length);
  });
});

describe("character words", () => {
  const speeches = [
    ["Alma", "The teapot! The teapot and the ladder."],
    ["Boris", "A ladder, a ladder and a trombone."],
    ["Clive", "A penguin?"],
  ].map(([character = "", text = ""], row) => ({ row, episode: EPISODE, character, text }));
  const script = ["ladder", "penguin", "teapot", "trombone"];

  it("are the ones that someone says more than their share of", () => {
    // Alma and Boris each say 3 of the 7 script words. A third of the ladders is less.
    expect([...pickCharacterWords(speeches, script, 1)]).toEqual([
      ["Boris", ["ladder", "trombone"]],
      ["Alma", ["teapot"]],
      ["Clive", ["penguin"]],
    ]);
  });

  it("leave out characters with too few, and words that aren't on the script list", () => {
    const lists = pickCharacterWords(speeches, script, 2);
    expect([...lists.keys()]).toEqual(["Boris"]);
    expect(lists.get("Boris")).not.toContain("a");
  });
});

describe("the whole build", () => {
  const config: BuildConfig = {
    split: SPLIT,
    speakers: new Map([["BORSI", "BORIS"]]),
    common: ["you", "know", "what", "i", "mean"],
    keptOut: ["purple"],
    misspelled: [],
    homophones: [],
    notWords: ["nobody"],
    famous: parsePointers(`5:0+4 ${lineCheck("polish the trombone gently")} S01E01 a request`),
    canon: ["trombone"],
    scriptWords: 8,
    characterWords: 2,
  };
  const build = () => buildPools({ id: "made up", scripts: SCRIPTS, episodes: EPISODES }, config);
  const { files, lock } = build();
  const read = (name: string) => JSON.parse(files.get(`${LINES_DIR}${name}.json`) ?? "null");

  it("gives every line its credit", () => {
    const credits = read("credits") as { episodes: [string, string][]; characters: string[] };
    const credited = (read("6") as [string, number, number, number][]).map(
      ([text, e, c, times]) => [text, credits.characters[c], credits.episodes[e]?.[1], times],
    );
    expect(credited).toEqual([["the teapot is whistling a waltz", "Alma", "The Teapot", 2]]);
  });

  it("keeps the famous line in its own pool only", () => {
    expect((read("famous") as unknown[][]).map(([text]) => text)).toEqual([
      "polish the trombone gently",
    ]);
    const everything = [...files].filter(([path]) => !path.endsWith("famous.json"));
    expect(everything.filter(([, content]) => content.includes("trombone gently"))).toEqual([]);
  });

  it("gives the same files every time, and records their hashes", () => {
    expect([...build().files]).toEqual([...files]);
    expect(build().lock).toEqual(lock);
    const lines = Object.keys(lock.lines).map((name) => `${LINES_DIR}${name}.json`);
    expect([...lines, ...Object.keys(lock.words)]).toEqual([...files.keys()]);
    expect(lock.words[SCRIPT_WORDS_FILE]?.size).toBe(8);
    expect(files.get(CHARACTER_WORDS_FILE)).toMatch(/^ {2}Alma: `$/m);
  });
});
