import { parseArgs } from "node:util";

/** Every option there is. The help text must mention each one (cli.test.ts checks). */
export const OPTIONS = {
  words: { type: "string", short: "w" },
  bits: { type: "string", short: "b" },
  canon: { type: "string" },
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

export type Options = ReturnType<typeof parseOptions>["values"];

/** Splits the command line into options and the rest. Throws on unknown options. */
export function parseOptions(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: OPTIONS,
  });
}

/**
 * Reads a plain decimal number. Anything else becomes NaN, which every later check
 * rejects; `Number()` alone would also accept "", "0x10" and "1e3".
 */
export function toNumber(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}
