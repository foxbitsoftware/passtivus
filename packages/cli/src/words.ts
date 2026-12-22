import {
  FLOOR_BITS,
  hatch,
  type Place,
  planWords,
  SettingsError,
  type WordsRecipe,
  wholeNumber,
} from "@passtivus/core";
import type { Host } from "./host.ts";
import { type Options, toNumber } from "./options.ts";
import { breakdown, strengthLine, toJson } from "./report.ts";

const MAX_COUNT = 1000;

/** The words command: makes passphrases, then says how strong they are. */
export function words(options: Options, tinsel: boolean, host: Host): void {
  if (options.json && options.copy) {
    throw new SettingsError("--json prints the passphrase and --copy doesn't, so pick one");
  }
  const count = wholeNumber("Count", toNumber(options.count) ?? 1, 1, MAX_COUNT);
  const digits = toNumber(options.digits) ?? 0;
  const symbols = toNumber(options.symbols) ?? 0;
  // On their own these would change nothing, and look as if they had.
  if (options["symbol-set"] !== undefined && symbols === 0) {
    throw new SettingsError("--symbol-set needs --symbols, such as --symbols 1");
  }
  if (options.place !== undefined && digits === 0 && symbols === 0) {
    throw new SettingsError("--place needs --digits or --symbols, such as --digits 2");
  }

  const recipe = planWords({
    words: toNumber(options.words),
    bits: toNumber(options.bits),
    canon: toNumber(options.canon),
    digits,
    symbols,
    symbolSet: options["symbol-set"],
    caps: toNumber(options.caps),
    place: options.place as Place | undefined, // planWords checks it
    separator: options.sep,
    force: options.force,
  });
  const passphrases = Array.from({ length: count }, () => recipe.generate(host.random));

  if (options.json) host.stdout(toJson(recipe, passphrases));
  else show(options, passphrases, recipe, tinsel, host);

  // Even when piped: whoever used --force should know what it let through.
  if (recipe.belowFloor) {
    const warning = `Warning: below the ${FLOOR_BITS}-bit minimum, so this is easy to guess.`;
    host.stderr(`${host.style("yellow", warning)}\n`);
  }
}

function show(
  options: Options,
  passphrases: readonly string[],
  recipe: WordsRecipe,
  tinsel: boolean,
  host: Host,
): void {
  const count = passphrases.length;
  // Copy first: if that fails, nothing should look as if it had worked.
  if (options.copy) host.copy(passphrases.join("\n"));
  const banner = hatch({ type: "start", now: host.now }, { tinsel }).join("\n");
  if (banner !== "") host.stderr(`${host.style("dim", banner)}\n\n`);
  if (options.copy) {
    if (host.interactive) host.stderr(copiedLine(count, tinsel));
  } else {
    host.stdout(passphrases.map((passphrase) => `${passphrase}\n`).join(""));
  }

  const explain = options.explain || options["feats-of-strength"];
  const report = { tinsel, count };
  if (host.interactive) host.stderr("\n");
  if (host.interactive || explain) host.stderr(strengthLine(recipe, report, host));
  if (explain) host.stderr(`\n${breakdown(recipe.strength, report, host)}`);
}

function copiedLine(count: number, tinsel: boolean): string {
  const what = count === 1 ? "it" : `all ${count}`;
  const cheer = hatch({ type: "copied" }, { tinsel }).map((line) => `${line} `);
  return `${cheer.join("")}Copied ${what} to the clipboard, where it stays until you copy something else.\n`;
}
