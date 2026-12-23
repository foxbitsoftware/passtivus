import { readFileSync } from "node:fs";
import { hatch, RefusedError, SettingsError, type WordPool } from "@passtivus/core";
import type { Host } from "./host.ts";
import { NoLinesError } from "./lines.ts";
import { done, page, type Section, sentence, withCommand } from "./look.ts";
import type { Mode, Options } from "./options.ts";
import { checkWithoutLines, phrasePlan } from "./phrase.ts";
import {
  loadSettings,
  makeWordList,
  parseSettings,
  type Settings,
  settingsText,
  withSaved,
} from "./settings.ts";
import { wordsPlan } from "./words.ts";

/**
 * The import command. A JSON file replaces the settings, except for the word list if it has
 * none, unless it's empty: that clears everything. Any other file is taken for a word list,
 * and replaces only that.
 */
export function importCommand(path: string, tinsel: boolean, host: Host): void {
  const text = host.readFile(path).replace(/^\uFEFF/, "");
  const isSettings = /^\s*[{[]/.test(text);
  const { settings, report } = isSettings ? importSettings(text, host) : importWords(text, host);
  const noLines = tryOut(settings, host);
  host.settingsFile.write(settingsText(settings));
  const [[first = "", ...others] = [], ...rest] = report;
  const sections = [
    joke(tinsel, host),
    [`${done(tinsel, host)}${first}`, ...others.map((line) => (tinsel ? `  ${line}` : line))],
    ...rest,
    noLines && isSettings
      ? [
          `${sentence(noLines.problem)}, so the settings for phrases couldn't be fully tried.`,
          withCommand(noLines.advice, host),
        ]
      : [],
    [host.style("dim", `Saved in ${host.settingsFile.path}`)],
  ];
  host.stdout(page(sections, host));
}

/** The export command: prints the settings, for `import` on another computer. */
export function exportCommand(saved: Settings, tinsel: boolean, host: Host): void {
  const say = (section: Section) => {
    if (host.interactive && section.length > 0) host.stderr(page([section], host));
  };
  say(joke(tinsel, host));
  // No margin here: it's the file itself, for whoever copies it from the screen.
  host.stdout(settingsText(saved));
  if (Object.keys(saved).length === 0) {
    say(["That's empty, because nothing has been imported yet."]);
  }
}

function joke(tinsel: boolean, host: Host): Section {
  return hatch({ type: "import-export" }, { tinsel }).map((line) => host.style("dim", line));
}

/** `Host.readFile` for real. */
export function readFile(path: string): string {
  try {
    return decode(readFileSync(path));
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    throw new SettingsError(
      code === "ENOENT" ? `there's no file called "${path}"` : `couldn't read "${path}" (${code})`,
    );
  }
}

/** Windows PowerShell saves what `export` prints as UTF-16, which starts with a mark. */
function decode(bytes: Buffer): string {
  const [first, second] = bytes;
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return bytes.toString("utf8");
}

interface Imported {
  readonly settings: Settings;
  /** The first line says what worked. */
  readonly report: readonly Section[];
}

function importSettings(text: string, host: Host): Imported {
  const settings = parseSettings(text);
  const list = settings["word-list"];
  const parts = [
    ...(settings.phrase ? ["defaults for phrases"] : []),
    ...(settings.words ? ["defaults for words"] : []),
    ...(settings["no-tinsel"] ? ["no tinsel"] : []),
    ...(list ? [`a list of ${count(list.size)} words`] : []),
  ];
  if (parts.length === 0) {
    const report = [["Those settings are empty, so everything is back to how it was at first."]];
    return { settings, report };
  }
  const kept = list ? undefined : savedList(host);
  const before = kept
    ? `the settings from before, but your list of ${count(kept.size)} words stays`
    : "all of the settings from before";
  return {
    settings: kept ? { ...settings, "word-list": kept } : settings,
    report: [
      [`Imported ${parts.join(", ")}.`, `That replaces ${before}.`],
      ["Options that you type still win, and --defaults leaves the settings out."],
    ],
  };
}

/** The word list from before. Broken settings have none: better ones just replace them. */
function savedList(host: Host): WordPool | undefined {
  try {
    return loadSettings(host)["word-list"];
  } catch (error) {
    if (error instanceof SettingsError) return undefined;
    throw error;
  }
}

function importWords(text: string, host: Host): Imported {
  const { words, skipped, repeats } = parseWordList(text);
  if (skipped > words.length + repeats) {
    throw new SettingsError(
      "that doesn't look like a word list: most of its lines aren't one word of letters a to z",
    );
  }
  const list = makeWordList(words);
  const left = [
    ...(skipped > 0 ? [`lines that aren't one word of letters a to z (${count(skipped)})`] : []),
    ...(repeats > 0 ? [`repeats (${count(repeats)})`] : []),
  ];
  return {
    settings: { ...loadSettings(host), "word-list": list },
    report: [
      [
        `Imported ${count(list.size)} words, worth ${Math.log2(list.size).toFixed(1)} bits each.`,
        ...(left.length > 0 ? [`Left out: ${left.join(", ")}.`] : []),
      ],
      [withCommand("To use them: passtivus big-salad --imported", host)],
    ],
  };
}

/** Reads one word per line. Dice numbers in front of them, as in Diceware lists, are fine. */
export function parseWordList(text: string): {
  readonly words: readonly string[];
  readonly skipped: number;
  readonly repeats: number;
} {
  const words = new Set<string>();
  let skipped = 0;
  let repeats = 0;
  for (const line of text.split(/\r\n|\r|\n/).map((each) => each.trim())) {
    if (line === "" || line.startsWith("#")) continue;
    const word = line.replace(/^\d+[\s.:,]+/, "").toLowerCase();
    if (!/^[a-z]+$/.test(word)) skipped++;
    else if (words.has(word)) repeats++;
    else words.add(word);
  }
  return { words: [...words], skipped, repeats };
}

/**
 * Plans with the new settings, so that they can't be saved if no command could use them. If that
 * takes lines that aren't here, it checks what it can, and returns what's wrong with the lines.
 */
function tryOut(settings: Settings, host: Host): NoLinesError | undefined {
  let noLines: NoLinesError | undefined;
  const attempt = (mode: Mode, plan: (options: Options) => unknown) => {
    try {
      plan(withSaved({}, settings[mode]).options);
    } catch (error) {
      if (error instanceof SettingsError || error instanceof RefusedError) {
        throw new SettingsError(`the settings for "${mode}" don't work: ${error.message}`);
      }
      throw error;
    }
  };
  if (settings.phrase) {
    attempt("phrase", (options) => {
      try {
        phrasePlan(options, { regifted: false, tinsel: false }, host);
      } catch (error) {
        if (!(error instanceof NoLinesError)) throw error;
        noLines = error;
        checkWithoutLines(options);
      }
    });
  }
  if (settings.words) attempt("words", (options) => wordsPlan(options, settings["word-list"]));
  return noLines;
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}
