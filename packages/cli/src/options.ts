import { parseArgs } from "node:util";
import { type ExtrasOptions, type Place, SettingsError } from "@passtivus/core";

/** Every option there is. The help text must mention each one (cli.test.ts checks). */
export const OPTIONS = {
  lines: { type: "string" },
  length: { type: "string" },
  famous: { type: "boolean" },
  words: { type: "string", short: "w" },
  canon: { type: "string" },
  bits: { type: "string", short: "b" },
  digits: { type: "string" },
  symbols: { type: "string" },
  "symbol-set": { type: "string" },
  caps: { type: "string" },
  place: { type: "string" },
  sep: { type: "string", short: "s" },
  force: { type: "boolean" },
  count: { type: "string", short: "n" },
  copy: { type: "boolean" },
  json: { type: "boolean" },
  explain: { type: "boolean" },
  "feats-of-strength": { type: "boolean" },
  "no-tinsel": { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

type OptionName = keyof typeof OPTIONS;
export type Options = ReturnType<typeof parseOptions>["values"];
export type Command = "phrase" | "words" | "check" | "festivus";

/** Splits the command line into options and the rest. Throws on unknown options. */
export function parseOptions(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: OPTIONS,
  });
}

const EVERYWHERE: readonly OptionName[] = ["no-tinsel", "help", "version"];
const ONLY_FOR: Partial<Record<OptionName, Command>> = {
  lines: "phrase",
  length: "phrase",
  famous: "phrase",
  words: "words",
  canon: "words",
};

/** Refuses options the command has no use for, rather than looking as if they'd worked. */
export function checkOptionsFor(command: Command, options: Options): void {
  for (const name of Object.keys(options) as OptionName[]) {
    if (EVERYWHERE.includes(name)) continue;
    const owner = ONLY_FOR[name];
    if (owner !== undefined && owner !== command) {
      throw new SettingsError(`--${name} only works with "passtivus ${owner}"`);
    }
    if (command === "festivus" || (command === "check" && name !== "json")) {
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
