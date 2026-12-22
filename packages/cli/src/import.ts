import { readFileSync } from "node:fs";
import { hatch, RefusedError, SettingsError } from "@passtivus/core";
import type { Host } from "./host.ts";
import { NoLinesError } from "./lines.ts";
import type { Mode, Options } from "./options.ts";
import { phrasePlan } from "./phrase.ts";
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
 * The import command. A JSON file replaces all of the settings. Any other file is taken for
 * a word list, and replaces only that.
 */
export function importCommand(path: string, tinsel: boolean, host: Host): void {
  const text = host.readFile(path).replace(/^\uFEFF/, "");
  const isSettings = /^\s*[{[]/.test(text);
  const { settings, report } = isSettings ? importSettings(text) : importWords(text, host);
  tryOut(settings, host);
  host.settingsFile.write(settingsText(settings));
  joke(tinsel, host);
  host.stdout(`${[...report, `Saved in ${host.settingsFile.path}`].join("\n")}\n`);
}

/** The export command: prints the settings, for `import` on another computer. */
export function exportCommand(saved: Settings, tinsel: boolean, host: Host): void {
  joke(tinsel, host);
  host.stdout(settingsText(saved));
  if (host.interactive && Object.keys(saved).length === 0) {
    host.stderr("That's empty, because nothing has been imported yet.\n");
  }
}

function joke(tinsel: boolean, host: Host): void {
  for (const line of hatch({ type: "import-export" }, { tinsel })) {
    host.stderr(`${host.style("dim", line)}\n\n`);
  }
}

/** `Host.readFile` for real. */
export function readFile(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    throw new SettingsError(
      code === "ENOENT" ? `there's no file called "${path}"` : `couldn't read "${path}" (${code})`,
    );
  }
}

interface Imported {
  readonly settings: Settings;
  readonly report: readonly string[];
}

function importSettings(text: string): Imported {
  const settings = parseSettings(text);
  const list = settings["word-list"];
  const parts = [
    ...(settings.phrase ? ["defaults for phrases"] : []),
    ...(settings.words ? ["defaults for words"] : []),
    ...(settings["no-tinsel"] ? ["no tinsel"] : []),
    ...(list ? [`a list of ${count(list.size)} words`] : []),
  ];
  const report =
    parts.length === 0
      ? ["Those settings are empty, so everything is back to how it was at first."]
      : [
          `Imported ${parts.join(", ")}. That replaces all of the settings from before.`,
          "Options that you type still win, and --defaults leaves the settings out.",
        ];
  return { settings, report };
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
      `Imported ${count(list.size)} words, worth ${Math.log2(list.size).toFixed(1)} bits each.`,
      ...(left.length > 0 ? [`Left out: ${left.join(", ")}.`] : []),
      "To use them: passtivus words --imported",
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

/** Plans with the new settings, so that they can't be saved if no command could use them. */
function tryOut(settings: Settings, host: Host): void {
  const attempt = (mode: Mode, plan: (options: Options) => unknown) => {
    try {
      plan(withSaved({}, settings[mode]).options);
    } catch (error) {
      if (error instanceof NoLinesError) return; // It can't tell without them.
      if (error instanceof SettingsError || error instanceof RefusedError) {
        throw new SettingsError(`the settings for "${mode}" don't work: ${error.message}`);
      }
      throw error;
    }
  };
  if (settings.phrase) {
    attempt("phrase", (options) => phrasePlan(options, { regifted: false, tinsel: false }, host));
  }
  if (settings.words) attempt("words", (options) => wordsPlan(options, settings["word-list"]));
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}
