/** The settings that `import` saves: default options for each mode, and a word list. */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { SettingsError, WordPool } from "@passtivus/core";
import type { Host } from "./host.ts";
import {
  canSave,
  type Mode,
  OPTIONS,
  type OptionName,
  type Options,
  onlyMainNames,
  onlyPlainNames,
} from "./options.ts";

export interface Settings {
  readonly phrase?: Options;
  readonly words?: Options;
  readonly "no-tinsel"?: boolean;
  readonly "word-list"?: WordPool;
}

/** Where the settings are kept. */
export interface SettingsFile {
  readonly path: string;
  /** Returns undefined if there's no such file. */
  read(): string | undefined;
  write(text: string): void;
}

/** With fewer words, each is worth less than 7 bits, and it takes too many of them. */
const FEWEST_WORDS = 128;

/** The home folder, if there is one. Node throws for a user that the system doesn't know. */
export function homeFolder(find: () => string = homedir): string | undefined {
  try {
    return find() || undefined;
  } catch {
    return undefined;
  }
}

/** Where programs keep their settings on this system, or undefined if there's no such place. */
export function settingsPath(
  platform: NodeJS.Platform,
  env: { readonly APPDATA?: string | undefined; readonly XDG_CONFIG_HOME?: string | undefined },
  home: string | undefined,
): string | undefined {
  if (platform === "win32") {
    const { join } = path.win32;
    const roaming = env.APPDATA || (home && join(home, "AppData", "Roaming"));
    return roaming && join(roaming, "passtivus", "settings.json");
  }
  const { isAbsolute, join } = path.posix;
  // Its specification says to ignore a relative one.
  const xdg = env.XDG_CONFIG_HOME ?? "";
  const config = isAbsolute(xdg) ? xdg : home && join(home, ".config");
  return config && join(config, "passtivus", "settings.json");
}

/** `Host.settingsFile` for real. Without a path, there are no settings, and none can be saved. */
export function settingsFile(file: string | undefined): SettingsFile {
  if (file === undefined) {
    return {
      path: "nowhere",
      read: () => undefined,
      write: () => {
        throw new SettingsError("Couldn't save the settings, because there's no home folder");
      },
    };
  }
  return {
    path: file,
    read: () => {
      try {
        return readFileSync(file, "utf8");
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        // ENOTDIR: one of its folders is a file, as with HOME=/dev/null.
        if (code === "ENOENT" || code === "ENOTDIR") return undefined;
        throw new SettingsError(`Couldn't read the saved settings in ${file} (${code})`);
      }
    },
    write: (text) => {
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        replaceFile(file, text);
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        throw new SettingsError(`Couldn't save the settings in ${file} (${code})`);
      }
    },
  };
}

/** Writes a new file, then puts it in place, so that failing half way leaves the old one alone. */
function replaceFile(file: string, text: string): void {
  // If it's a link, as people with a folder of dotfiles have, it stays one.
  const target = existsSync(file) ? realpathSync(file) : file;
  const draft = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(draft, text, { flush: true });
    renameSync(draft, target);
  } catch (error) {
    rmSync(draft, { force: true });
    throw error;
  }
}

/** The saved settings, or none. Throws a `SettingsError` if someone broke the file. */
export function loadSettings({ settingsFile }: Host): Settings {
  const text = settingsFile.read();
  if (text === undefined) return {};
  try {
    return parseSettings(text);
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
    throw new SettingsError(
      `the saved settings don't work: ${error.message}. Fix or delete ${settingsFile.path}`,
    );
  }
}

/** Reads settings, and refuses whatever it doesn't know rather than ignoring it. */
export function parseSettings(text: string): Settings {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new SettingsError("that isn't valid JSON");
  }
  if (!isObject(json)) throw new SettingsError("settings must be a JSON object");
  const { phrase, words, "no-tinsel": noTinsel, "word-list": list, ...rest } = json;
  const [unknown] = Object.keys(rest);
  if (unknown !== undefined) {
    throw new SettingsError(
      `there's no setting called ${JSON.stringify(unknown)}. ` +
        'There are "phrase", "words", "no-tinsel" and "word-list"',
    );
  }
  if (noTinsel !== undefined && typeof noTinsel !== "boolean") {
    throw new SettingsError('"no-tinsel" must be true or false');
  }
  return {
    ...(phrase === undefined ? {} : { phrase: parseOptionsFor("phrase", phrase) }),
    ...(words === undefined ? {} : { words: parseOptionsFor("words", words) }),
    ...(noTinsel ? { "no-tinsel": true } : {}),
    ...(list === undefined ? {} : { "word-list": parseSavedWords(list) }),
  };
}

function parseOptionsFor(mode: Mode, json: unknown): Options {
  if (!isObject(json)) throw new SettingsError(`"${mode}" must be a JSON object`);
  const options = Object.entries(json).map(([name, value]) => {
    if (!canSave(mode, name)) {
      throw new SettingsError(`${JSON.stringify(name)} can't be saved for "${mode}"`);
    }
    if (OPTIONS[name].type === "boolean") {
      if (typeof value !== "boolean") throw new SettingsError(`"${name}" must be true or false`);
      return [name, value || undefined];
    }
    if (typeof value !== "string" && typeof value !== "number") {
      throw new SettingsError(`"${name}" must be a number or text`);
    }
    return [name, String(value)];
  });
  // The rest of the code goes by the plain names, such as RIVALS.
  return onlyPlainNames(Object.fromEntries(options.filter(([, value]) => value !== undefined)));
}

function parseSavedWords(list: unknown): WordPool {
  if (typeof list !== "string") {
    throw new SettingsError('"word-list" must be text, with spaces between the words');
  }
  try {
    return makeWordList(list.split(/\s+/).filter((word) => word !== ""));
  } catch (error) {
    if (error instanceof RangeError) throw new SettingsError(error.message);
    throw error;
  }
}

/** A person's own words, as a pool that says so in the strength breakdown. */
export function makeWordList(words: readonly string[]): WordPool {
  if (words.length < FEWEST_WORDS) {
    throw new SettingsError(
      `a word list needs at least ${FEWEST_WORDS} different words, but this has ${words.length}`,
    );
  }
  return new WordPool("imported", words);
}

/** The text that `parseSettings` reads back. */
export function settingsText(settings: Settings): string {
  const { "word-list": list, phrase, words, ...rest } = settings;
  const document = {
    ...rest,
    ...(phrase ? { phrase: asSaved(phrase) } : {}),
    ...(words ? { words: asSaved(words) } : {}),
    ...(list ? { "word-list": list.words.join(" ") } : {}),
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** By their main names. Numbers look better without quotes. Separators and symbols stay text: "007" isn't 7. */
function asSaved(options: Options): Record<string, unknown> {
  const isText = new Set(["sep", "symbol-set", "character", "length"]);
  return Object.fromEntries(
    Object.entries(onlyMainNames(options)).map(([name, value]) => [
      name,
      typeof value === "string" && !isText.has(name) && /^\d+(\.\d+)?$/.test(value)
        ? Number(value)
        : value,
    ]),
  );
}

/** Options that rule each other out, so typing one drops the other if it was only saved. */
const RIVALS: readonly (readonly [OptionName, OptionName])[] = [
  ["words", "bits"],
  ["character", "imported"],
  ["caps", "lowercase"],
  ["famous", "length"],
];

/** Fills in what wasn't typed, and says which options that were. */
export function withSaved(
  typed: Options,
  saved: Options = {},
): { readonly options: Options; readonly used: Options } {
  const isTyped = (name: string) => typed[name as OptionName] !== undefined;
  const isRivaled = (name: string) =>
    RIVALS.some(([a, b]) => (name === a && isTyped(b)) || (name === b && isTyped(a)));
  const used: Options = Object.fromEntries(
    Object.entries(saved).filter(([name]) => !isTyped(name) && !isRivaled(name)),
  );
  return { options: { ...used, ...typed }, used };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
