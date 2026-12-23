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
import { breachLines, whileLookingUp, withBreaches } from "./breaches.ts";
import type { Host } from "./host.ts";
import { done, layOut, paintPassphrase, poster, type Section } from "./look.ts";
import { type Options, toNumber } from "./options.ts";
import { describePlan, toJson } from "./report.ts";

const MAX_COUNT = 1000;

/** One passphrase. Only phrases have credits. */
export interface Made {
  readonly passphrase: string;
  readonly credits?: readonly Credit[];
  /** How many times it has leaked, if it was looked up. */
  readonly breaches?: number;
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
  /** Between the words. */
  readonly separator: string;
  /** What this strength is enough for. */
  readonly goodFor?: string | undefined;
  /** Shown under the strength. */
  readonly notes?: readonly string[] | undefined;
  /** What to use where this isn't enough. */
  readonly advice?: string | undefined;
  /** For --yada. */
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
    const name = options.yada ? "--yada" : "--mask";
    throw new SettingsError(
      `${name} hides most of the passphrase, so it needs --copy or --interactive`,
    );
  }
  const count = wholeNumber("Count", toNumber(options.count) ?? 1, 1, MAX_COUNT);
  const fresh = Array.from({ length: count }, () => plan.make(host.random));
  // Before anything is printed: if this fails, nothing should look as if it had worked.
  const made = options["breach-check"]
    ? await whileLookingUp(count, host, () => withBreaches(fresh, host))
    : fresh;

  if (options.json) host.stdout(toJson(plan, made));
  else if (host.interactive) return show(plan, made, options, tinsel, host);
  else if (options.copy) await host.copy(together(made));
  else for (const { passphrase } of made) host.stdout(`${passphrase}\n`);

  // Nobody is reading, except for what they asked for, and what --force let through.
  if (options.explain && !options.json) {
    host.stderr(layOut(describePlan(plan, options, { tinsel, count }, host), host));
  }
  if (options["breach-check"] && !options.json) {
    host.stderr(layOut([breachLines(plan, made, tinsel, host)], host));
  }
  for (const warning of warnings(plan, host)) host.stderr(`${warning}\n`);
}

const together = (made: readonly Made[]) => made.map(({ passphrase }) => passphrase).join("\n");

/** What --force let through. */
export function warnings({ belowFloor, bare, together }: Plan, host: Host): string[] {
  const reasons = [
    belowFloor ? `below the ${FLOOR_BITS}-bit minimum, so this is easy to guess` : [],
    bare ? "nothing random was added, so this is a quote, not a password" : [],
    together ? "nothing shows where one word ends and the next begins" : [],
  ].flat();
  return reasons.map((reason) => host.style("yellow", `Warning: ${reason}.`));
}

/** For a person at a terminal: the passphrases on stdout, and everything about them on stderr. */
async function show(
  plan: Plan,
  made: readonly Made[],
  options: Options,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  // Copy first: if that fails, nothing should look as if it had worked.
  const seconds = options.copy ? await host.copy(together(made)) : undefined;
  const say = (sections: readonly Section[]) => host.stderr(`${layOut(sections, host)}\n`);
  host.stderr("\n");
  const [banner] = hatch({ type: "start", now: host.now }, { tinsel });
  if (banner !== undefined) say([poster(banner, host)]);

  if (options.copy) {
    // No credits: who says it and where gives most of a line away to anyone watching.
    if (options.mask) host.stderr(`${maskedText(plan, made, tinsel, host)}\n`);
    say([copiedLines(made.length, seconds, tinsel, host)]);
  } else {
    for (const [i, each] of made.entries()) {
      const credits = creditLines(plan, each, tinsel, host);
      if (i > 0 && credits.length > 0) host.stderr("\n");
      host.stdout(`${paintPassphrase(each.passphrase, plan.separator, host)}\n`);
      if (credits.length > 0) host.stderr(layOut([credits], host));
    }
    host.stderr("\n");
  }
  say([
    ...describePlan(plan, options, { tinsel, count: made.length }, host),
    options["breach-check"] ? breachLines(plan, made, tinsel, host) : [],
    warnings(plan, host),
  ]);
}

/** Who said each line. Never show these for a passphrase that isn't on screen itself. */
export function creditLines(
  { creditLine }: Plan,
  { credits = [] }: Made,
  tinsel: boolean,
  host: Host,
): Section {
  if (creditLine === undefined) return [];
  const jokes = credits.flatMap(({ episode }) => hatch({ type: "credit", episode }, { tinsel }));
  return [
    ...credits.map((credit) => host.style("dim", creditLine(credit))),
    ...new Set(jokes), // once is enough for two lines
  ];
}

/** What to show instead, where the passphrases would be, and what that leaves to guess. */
export function maskedText(
  { masked, strength }: Plan,
  made: readonly Made[],
  tinsel: boolean,
  host: Host,
): string {
  const [word = "***"] = hatch({ type: "mask" }, { tinsel });
  const lines = made.map(
    ({ passphrase }) => `${host.style("bold", masked.hide(passphrase, word))}\n`,
  );
  if (masked.bitsLeft === strength.bits) return lines.join("");
  const left = `${wholeBits(masked.bitsLeft)} bits${made.length > 1 ? " each" : ""}`;
  return lines.join("") + layOut([[`Anyone who sees that still has ${left} to guess.`]], host);
}

export function copiedLines(
  count: number,
  seconds: number | undefined,
  tinsel: boolean,
  host: Host,
): Section {
  const what = count === 1 ? "it" : `all ${count}`;
  const cheer = hatch({ type: "copied" }, { tinsel }).map((line) => `${line} `);
  return [
    `${done(tinsel, host)}${cheer.join("")}Copied ${what} to the clipboard.`,
    `${tinsel ? "  " : ""}${
      seconds === undefined
        ? "It stays there until you copy something else."
        : `It's cleared in ${seconds} seconds, unless you copy something else first.`
    }`,
  ];
}
