import {
  type Credit,
  FLOOR_BITS,
  hatch,
  type RandomSource,
  SettingsError,
  type Strength,
  wholeBits,
  wholeNumber,
} from "@passtivus/core";
import type { Host } from "./host.ts";
import { type Options, toNumber } from "./options.ts";
import { describePlan, toJson } from "./report.ts";

const MAX_COUNT = 1000;

/** One passphrase. Only phrases have credits. */
export interface Made {
  readonly passphrase: string;
  readonly credits?: readonly Credit[];
}

/** What a mode has to say about its settings, before anything is generated. */
export interface Plan {
  readonly mode: "phrase" | "words";
  readonly strength: Strength;
  readonly belowFloor: boolean;
  /** --force let through a line with nothing random added. */
  readonly bare?: boolean;
  /** --force let through lowercase words with no separator. */
  readonly together: boolean;
  /** What this strength is enough for. */
  readonly goodFor?: string | undefined;
  /** Shown under the strength. */
  readonly notes?: readonly string[] | undefined;
  /** For --mask. */
  readonly masked: {
    /** What to show instead of a passphrase, with `word` for what's hidden. */
    hide(passphrase: string, word: string): string;
    /** The strength left against someone who sees that. */
    readonly bitsLeft: number;
  };
  creditLine?(credit: Credit): string;
  make(random: RandomSource): Made;
}

/** Makes passphrases, then says how strong they are. The same for every mode. */
export async function generate(
  plan: Plan,
  options: Options,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  if (options.json && options.copy) {
    throw new SettingsError("--json prints the passphrase and --copy doesn't, so pick one");
  }
  if (options.mask && !options.copy) {
    throw new SettingsError(
      "--mask hides most of the passphrase, so it needs --copy or --interactive",
    );
  }
  const count = wholeNumber("Count", toNumber(options.count) ?? 1, 1, MAX_COUNT);
  const made = Array.from({ length: count }, () => plan.make(host.random));

  if (options.json) host.stdout(toJson(plan, made));
  else await show(plan, made, options, tinsel, host);

  // Even when piped: whoever used --force should know what it let through.
  for (const warning of warnings(plan, host)) host.stderr(`${warning}\n`);
}

/** What --force let through. */
export function warnings({ belowFloor, bare, together }: Plan, host: Host): string[] {
  const reasons = [
    belowFloor ? `below the ${FLOOR_BITS}-bit minimum, so this is easy to guess` : [],
    bare ? "nothing random was added, so this is a quote, not a password" : [],
    together ? "nothing shows where one word ends and the next begins" : [],
  ].flat();
  return reasons.map((reason) => host.style("yellow", `Warning: ${reason}.`));
}

async function show(
  plan: Plan,
  made: readonly Made[],
  options: Options,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  // Copy first: if that fails, nothing should look as if it had worked.
  const all = made.map(({ passphrase }) => passphrase).join("\n");
  const seconds = options.copy ? await host.copy(all) : undefined;
  const banner = hatch({ type: "start", now: host.now }, { tinsel }).join("\n");
  if (banner !== "") host.stderr(`${host.style("dim", banner)}\n\n`);
  if (!options.copy) {
    for (const each of made) {
      host.stdout(`${each.passphrase}\n`);
      if (host.interactive) host.stderr(creditLines(plan, each, tinsel, host));
    }
  } else if (host.interactive) {
    // No credits: who says it and where gives most of a line away to anyone watching.
    if (options.mask) host.stderr(`${maskedLines(plan, made, tinsel).join("\n")}\n\n`);
    host.stderr(`${copiedLine(made.length, seconds, tinsel)}\n`);
  }

  if (host.interactive) host.stderr("\n");
  const report = describePlan(plan, options, { tinsel, count: made.length }, host);
  if (report !== "") host.stderr(report);
}

/** Who said each line. Never show these for a passphrase that isn't on screen itself. */
export function creditLines(
  { creditLine }: Plan,
  { credits = [] }: Made,
  tinsel: boolean,
  host: Host,
): string {
  if (creditLine === undefined) return "";
  const jokes = credits.flatMap(({ episode }) => hatch({ type: "credit", episode }, { tinsel }));
  return [
    ...credits.map((credit) => host.style("dim", `  ${creditLine(credit)}`)),
    ...new Set(jokes.map((joke) => `  ${joke}`)), // once is enough for two lines
  ]
    .map((line) => `${line}\n`)
    .join("");
}

/** What to show instead, and what that leaves to guess. */
export function maskedLines(
  { masked, strength }: Plan,
  made: readonly Made[],
  tinsel: boolean,
): string[] {
  const [word = "***"] = hatch({ type: "mask" }, { tinsel });
  const lines = made.map(({ passphrase }) => masked.hide(passphrase, word));
  if (masked.bitsLeft === strength.bits) return lines;
  const left = `${wholeBits(masked.bitsLeft)} bits${made.length > 1 ? " each" : ""}`;
  return [...lines, `Anyone who sees that still has ${left} to guess.`];
}

export function copiedLine(count: number, seconds: number | undefined, tinsel: boolean): string {
  const what = count === 1 ? "it" : `all ${count}`;
  const cheer = hatch({ type: "copied" }, { tinsel }).map((line) => `${line} `);
  const next =
    seconds === undefined
      ? "It stays there until you copy something else."
      : `It's cleared in ${seconds} seconds, unless you copy something else first.`;
  return `${cheer.join("")}Copied ${what} to the clipboard. ${next}`;
}
