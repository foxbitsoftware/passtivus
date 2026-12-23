import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePhrases, parseRenames, parseWords } from "./config.ts";
import { parseCsv, parseTable } from "./csv.ts";
import { findLine, formatPointer, lineCheck, parsePointers, resolveFamous } from "./famous.ts";
import { buildLinePools, isHardToRetype, type LineRules, withContractions } from "./line-pools.ts";
import { sentencesOf, wordsOf } from "./sentences.ts";
import {
  readTranscript,
  repairContractions,
  type Speech,
  speakerName,
  withoutStageDirections,
} from "./transcript.ts";

const fixture = (name: string) =>
  readFileSync(
    new URL(`../../../../tools/corpus-builder/fixtures/${name}`, import.meta.url),
    "utf8",
  );
const SCRIPTS = fixture("sample-scripts.csv");
const EPISODES = fixture("sample-episodes.csv");
const SPLIT = { id: "S01E01", firstId: "S01E00", secondStartsAt: 4 };

const EPISODE = { id: "S01E02", title: "The Umbrella" };
/** Speeches by Alma, one per text. */
const say = (...texts: string[]): Speech[] =>
  texts.map((text, row) => ({ row, episode: EPISODE, character: "Alma", text }));
const lines = (speech: string) =>
  sentencesOf(speech).map(({ words, cutOff }) => `${words.join(" ")}${cutOff ? " (cut off)" : ""}`);

describe("CSV", () => {
  it("reads quotes, commas and line breaks inside fields", () => {
    expect(parseCsv('a,"b, ""c""\nd",e\r\n1,,3')).toEqual([
      ["a", 'b, "c"\nd', "e"],
      ["1", "", "3"],
    ]);
  });

  it("refuses a missing column or an uneven row", () => {
    expect(() => parseTable("a,b\n1,2", ["c"])).toThrow(/no c column/);
    expect(() => parseTable("a,b\n1", ["a"])).toThrow(/Row 0 has 1 fields instead of 2/);
  });
});

describe("transcript", () => {
  const options = { split: SPLIT, renames: new Map([["BORSI", "BORIS"]]) };
  const { speeches, skipped } = readTranscript(SCRIPTS, EPISODES, options);

  it("leaves out rows that hold no speech", () => {
    expect(speeches.map((speech) => speech.row)).toEqual([0, 1, 3, 4, 5, 9, 10, 11]);
    expect(skipped).toEqual({
      "stage direction": 1,
      "not a speaker": 1,
      "a web link": 1,
      "no words": 1,
    });
  });

  it("splits two episodes that share an ID", () => {
    const titles = new Map(speeches.map(({ row, episode }) => [row, episode]));
    expect(titles.get(3)).toEqual({ id: "S01E00", title: "The Teapot" });
    expect(titles.get(4)).toEqual({ id: "S01E01", title: "The Ladder & The Lamp" });
    expect(titles.get(9)).toEqual({ id: "S01E02", title: "The Umbrella, Again" });
  });

  it("refuses to guess when an ID has two titles and no split", () => {
    expect(() => readTranscript(SCRIPTS, EPISODES)).toThrow(/S01E01 has 2 titles/);
  });

  it("refuses a row from an unknown episode", () => {
    const scripts = `${SCRIPTS}12,ALMA,Hello there.,9,S09E09,9\n`;
    expect(() => readTranscript(scripts, EPISODES, options)).toThrow(/Row 12 is from S09E09/);
  });

  it.each([
    ["ALMA (TO BORIS)", "Alma"],
    ["ALMA + BORIS", "Alma & Boris"],
    ["Alma/Boris", "Alma & Boris"],
    ["ALMA AND BORIS, together", "Alma & Boris"],
    ["BORSI", "Boris"],
    ["MR.PLUM", "Mr. Plum"],
    ["MAN#2", "Man #2"],
    ["ALMA\u0092S VOICE", "Alma's Voice"],
    ["* A note about teapots", undefined],
    ["", undefined],
    ["A long sentence that goes on about a teapot until a colon", undefined],
  ])("reads the speaker %j as %j", (raw, name) => {
    expect(speakerName(raw, options.renames)).toBe(name);
  });

  it.each([
    ["Hello (waves) there", "Hello there"],
    ["[Enter Boris] Hello", "Hello"],
    ["Hello (waves", "Hello"],
    ["Hello)", "Hello"],
    ["Hello (he (Boris) waves) there", "Hello there"],
    ["Hello [he [a man] (Boris)] there (waves", "Hello there"],
  ])("strips the stage directions from %j", (raw, text) => {
    expect(wordsOf(withoutStageDirections(raw))).toEqual(wordsOf(text));
  });

  it.each([
    ["I?m a lamp, and I?ve a ladder", "I'm a lamp, and I've a ladder"],
    ["That?s it. Don?t! They?re purple", "That's it. Don't! They're purple"],
    ["I,ll paint. It,s wet. I.m done", "I'll paint. It's wet. I'm done"],
    ["I&Mac226;m tall", "I'm tall"],
    ["How 're you? I 've a moth. I' ll wait", "How're you? I've a moth. I'll wait"],
    ["You re early, I m late", "You're early, I'm late"],
    ["It's 9 a.m. for Boris's T-shirt, re-dyed", "It's 9 a.m. for Boris's T-shirt, re-dyed"],
    ["Is it? So I met them, right?", "Is it? So I met them, right?"],
  ])("repairs the contractions in %j", (broken, text) => {
    expect(repairContractions(broken)).toBe(text);
  });
});

describe("sentences", () => {
  it.each<[string, string[]]>([
    ["Don’t! Is it a café? Yes; I'm sure.", ["dont", "is it a cafe", "yes", "im sure"]],
    ["Dr. Plum left. So did Mrs. Plum.", ["dr plum left", "so did mrs plum"]],
    ["J. Plum has no I.D. at 9 a.m. today.", ["j plum has no id", "at 9 am today"]],
    ["So do I. You know that.", ["so do i (cut off)", "you know that"]],
    ["I waited... and waited.", ["i waited and waited"]],
    ["I waited... You never came.", ["i waited", "you never came"]],
    ["I waited, but... I'm tired.", ["i waited but im tired"]],
    ["I gave it to...", ["i gave it to (cut off)"]],
    ["What are you looking at?", ["what are you looking at"]],
    ["I was polishing the--", ["i was polishing the (cut off)"]],
    ["I was polish-", ["i was polish (cut off)"]],
    ["A trombone -- a good one - is loud.", ["a trombone a good one is loud"]],
    ["Your. My umbrella.", ["your (cut off)", "my umbrella"]],
  ])("splits %j", (speech, expected) => {
    expect(lines(speech)).toEqual(expected);
  });
});

describe("line pools", () => {
  const none: LineRules = { common: new Set(), offensive: [], misspelled: [], famous: [] };
  const pool = (rules: Partial<LineRules>, ...texts: string[]) => {
    const { byLength, dropped } = buildLinePools(say(...texts), { ...none, ...rules });
    return { texts: [...byLength.values()].flat().map((line) => line.text), dropped };
  };

  it("counts a repeated line once, and remembers how often it's said", () => {
    const [first, second] = say("Polish the trombone.", "Polish the trombone!");
    const other = { ...(second as Speech), character: "Boris" };
    const { byLength } = buildLinePools([first as Speech, other], none);
    expect(byLength.get(3)).toEqual([
      { text: "polish the trombone", episode: EPISODE, character: "Alma", times: 2 },
    ]);
  });

  it("files lines by length, sorted", () => {
    const { byLength } = buildLinePools(say("Two words. Purple lamps. My ladder is tall."), none);
    expect([...byLength.keys()]).toEqual([2, 4]);
    expect(byLength.get(2)?.map((line) => line.text)).toEqual(["purple lamps", "two words"]);
  });

  it("leaves out single words, long speeches, digits and cut-off lines", () => {
    const long = `${"teapot ".repeat(13)}.`;
    const { texts, dropped } = pool({}, "Teapot.", long, "Paint 3 lamps.", "I was polishing the--");
    expect(texts).toEqual([]);
    expect(dropped).toMatchObject({ length: 2, digits: 1, "cut off": 1 });
  });

  it("drops lines with a kept-out word or phrase, but not ones that only look like it", () => {
    const { texts } = pool(
      { offensive: ["moth", "purple lamp"] },
      "A moth came in. My mothballs work. One purple lamp. Two purple lamps.",
    );
    expect(texts).toEqual(["my mothballs work", "two purple lamps"]);
  });

  it("drops a famous quote, longer lines with it, and pieces of it", () => {
    const { texts, dropped } = pool(
      { famous: ["polish the trombone gently"] },
      "Polish the trombone gently. Please polish the trombone gently, Boris. The trombone. A trombone.",
    );
    expect(texts).toEqual(["a trombone"]);
    expect(dropped).toMatchObject({ famous: 3 });
  });

  it("drops lines of nothing but everyday words, contractions included", () => {
    const common = new Set(["what", "is", "it", "that"]);
    const { texts } = pool({ common }, "What is it? What's that? It's that trombone.");
    expect(texts).toEqual(["its that trombone"]);
    expect([...withContractions(["what"])]).toContain("whats");
  });

  it.each([
    ["uh whistling teapots", true],
    ["ooooh a teapot", true],
    ["i i like it", true],
    ["w what is it", true],
    ["wh what is it", true],
    ["s a nice lamp", true],
    ["uhm a teapot", true],
    ["heh a teapot", true],
    ["whoah a teapot", true],
    ["huuh a teapot", true],
    ["huh whoa yeah hey he", false],
    ["no no no", false],
    ["oh a teapot", false],
    ["a ladder", false],
  ])("knows whether %j is hard to retype: %s", (line, hard) => {
    expect(isHardToRetype(line.split(" "))).toBe(hard);
  });
});

describe("famous lines", () => {
  const { speeches } = readTranscript(SCRIPTS, EPISODES, { split: SPLIT });
  const text = "polish the trombone gently";
  const pointer = `5:0+4 ${lineCheck(text)} S01E01 a request`;
  const resolve = (list: string) =>
    resolveFamous(parsePointers(list), speeches, ["moth", "whistling"]);

  it("looks up the words, the credit and how often it's said", () => {
    expect(resolve(`# a comment\n\n${pointer}`)).toEqual([
      {
        text,
        episode: { id: "S01E01", title: "The Ladder & The Lamp" },
        character: "Alma & Boris",
        times: 2,
      },
    ]);
  });

  it("finds a line and prints a pointer that resolves to it", () => {
    const [found] = findLine(wordsOf("The TEAPOT is"), speeches);
    if (!found) throw new Error("not found");
    expect(resolve(`${formatPointer(found.pointer)}  a teapot`)[0]?.text).toBe("the teapot is");
    expect(findLine(["zeppelin"], speeches)).toEqual([]);
    expect(findLine([], speeches)).toEqual([]);
  });

  it.each([
    ["the wrong words", `5:1+3 ${lineCheck(text)} S01E01 x`, /isn't where it should be/],
    ["the wrong episode", `5:0+4 ${lineCheck(text)} S01E02 x`, /isn't where it should be/],
    ["a missing row", `99:0+4 ${lineCheck(text)} S01E01 x`, /isn't where it should be/],
    ["a repeat", `${pointer}\n${pointer}`, /Listed twice/],
    ["a single word", `5:0+1 ${lineCheck("polish")} S01E01 x`, /can't be a passphrase line/],
    [
      "a banned word",
      `0:1+3 ${lineCheck("teapot is whistling")} S01E00 x`,
      /can't be a passphrase/,
    ],
    ["a digit", `4:8+3 ${lineCheck("painted 3 lamps")} S01E01 x`, /can't be a passphrase line/],
    ["a quote instead of a pointer", "polish the trombone gently", /Line 1 isn't a pointer/],
  ])("refuses %s", (_, list, message) => {
    expect(() => resolve(list)).toThrow(message);
  });
});

describe("config files", () => {
  it("ignores comments, and reads phrases", () => {
    expect(parseWords("# teapots\nlamp ladder\n\nmoth")).toEqual(["lamp", "ladder", "moth"]);
    expect(parsePhrases("lamp purple_lamp")).toEqual(["lamp", "purple lamp"]);
    expect(parseRenames("# typos\nBORSI = BORIS")).toEqual(new Map([["BORSI", "BORIS"]]));
  });

  it("refuses entries it can't use", () => {
    expect(() => parseWords("lamp Ladder")).toThrow(/"Ladder" isn't/);
    expect(() => parseWords("purple_lamp")).toThrow(/"purple_lamp" isn't/);
    expect(() => parseRenames("BORSI: BORIS")).toThrow(/Not a "name = name" line/);
  });
});
