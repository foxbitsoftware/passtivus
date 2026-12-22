import { parseArgs } from "node:util";
import { type ExtrasOptions, type Place, SettingsError } from "@passtivus/core";

/** Every option there is. The help text must mention each one (cli.test.ts checks). */
export const OPTIONS = {
  lines: { type: "string" },
  length: { type: "string" },
  famous: { type: "boolean" },
  character: { type: "string" },
  imported: { type: "boolean" },
  words: { type: "string", short: "w" },
  canon: { type: "string" },
  "no-repeats": { type: "boolean" },
  "no-double-dip": { type: "boolean" },
  bits: { type: "string", short: "b" },
  digits: { type: "string" },
  symbols: { type: "string" },
  "symbol-set": { type: "string" },
  caps: { type: "string" },
  place: { type: "string" },
  sep: { type: "string", short: "s" },
  "close-talker": { type: "boolean" },
  lowercase: { type: "boolean" },
  "low-talker": { type: "boolean" },
  force: { type: "boolean" },
  count: { type: "string", short: "n" },
  copy: { type: "boolean" },
  interactive: { type: "boolean", short: "i" },
  mask: { type: "boolean" },
  yada: { type: "boolean" },
  json: { type: "boolean" },
  explain: { type: "boolean" },
  "feats-of-strength": { type: "boolean" },
  defaults: { type: "boolean" },
  "no-tinsel": { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

export type OptionName = keyof typeof OPTIONS;
export type Options = ReturnType<typeof parseOptions>["values"];
/** The commands that generate something. */
export type Mode = "phrase" | "words";
export type Command = Mode | "check" | "rehearse" | "pools" | "import" | "export" | "festivus";

/** Splits the command line into options and the rest. Throws on unknown options. */
export function parseOptions(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: OPTIONS,
  });
}

/** The show's names for plainly named options. Both are in the help text. */
const ALIASES = {
  "feats-of-strength": { explain: true },
  "close-talker": { sep: "" },
  "low-talker": { lowercase: true },
  "no-double-dip": { "no-repeats": true },
  yada: { mask: true },
} as const satisfies Partial<Record<OptionName, Options>>;
export type Alias = keyof typeof ALIASES;

/** Sets what the aliases stand for. They stay set as well, for the jokes. */
export function withAliases(options: Options): Options {
  if (options["close-talker"] && options.sep) {
    throw new SettingsError(`--close-talker means --sep "", so it doesn't go with another --sep`);
  }
  const used = (Object.keys(ALIASES) as Alias[]).filter((name) => options[name]);
  return Object.assign({}, options, ...used.map((name) => ALIASES[name]));
}

const EVERYWHERE: readonly OptionName[] = ["no-tinsel", "help", "version"];
const ONLY_FOR: Partial<Record<OptionName, Mode>> = {
  lines: "phrase",
  length: "phrase",
  famous: "phrase",
  words: "words",
  canon: "words",
  "no-repeats": "words",
  "no-double-dip": "words",
  imported: "words",
};
/** Commands that generate nothing, and the few options they do take. */
const TAKES: Partial<Record<Command, readonly OptionName[]>> = {
  check: ["json", "defaults"],
  rehearse: ["defaults"],
  pools: ["json", "defaults"],
  import: [],
  export: [],
  festivus: ["defaults"],
};

/** What `import` can make a habit. Not --force: every weak result has to be asked for. */
const SAVABLE: readonly OptionName[] = [
  "lines",
  "length",
  "famous",
  "character",
  "imported",
  "words",
  "canon",
  "no-repeats",
  "bits",
  "digits",
  "symbols",
  "symbol-set",
  "caps",
  "place",
  "sep",
  "lowercase",
];

export function canSave(mode: Mode, name: string): name is OptionName {
  return SAVABLE.includes(name as OptionName) && (ONLY_FOR[name as OptionName] ?? mode) === mode;
}

/** Refuses options the command has no use for, rather than looking as if they'd worked. */
export function checkOptionsFor(command: Command, options: Options): void {
  for (const name of Object.keys(options) as OptionName[]) {
    if (EVERYWHERE.includes(name)) continue;
    const owner = ONLY_FOR[name];
    if (owner !== undefined && owner !== command) {
      throw new SettingsError(`--${name} only works with "passtivus ${owner}"`);
    }
    if (TAKES[command]?.includes(name) === false) {
      throw new SettingsError(`"${command}" doesn't take --${name}`);
    }
  }
}

/**
 * The options for digits, symbols and capitals. What isn't set stays undefined, so that
 * core can fill it in, or change it to reach --bits.
 */
export function extrasFrom(
  options: Options,
  defaults: { readonly digits: number; readonly symbols: number },
): ExtrasOptions {
  const digits = toNumber(options.digits);
  const symbols = toNumber(options.symbols);
  const none = {
    digits: (digits ?? defaults.digits) === 0,
    symbols: (symbols ?? defaults.symbols) === 0,
  };
  // On their own these would change nothing, and look as if they had.
  if (options["symbol-set"] !== undefined && none.symbols) {
    throw new SettingsError("--symbol-set needs --symbols, such as --symbols 1");
  }
  if (options.place !== undefined && none.digits && none.symbols) {
    throw new SettingsError("--place needs --digits or --symbols, such as --digits 2");
  }
  return {
    digits,
    symbols,
    symbolSet: options["symbol-set"],
    caps: toNumber(options.caps),
    place: options.place as Place | undefined, // core checks it
    lowercase: options.lowercase,
  };
}

/**
 * Reads a plain decimal number. Anything else becomes NaN, which every later check
 * rejects; `Number()` alone would also accept "", "0x10" and "1e3".
 */
export function toNumber(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}
