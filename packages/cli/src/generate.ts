import {
  type Credit,
  FLOOR_BITS,
  hatch,
  type RandomSource,
  SettingsError,
  type Strength,
  wholeNumber,
} from "@passtivus/core";
import type { Host } from "./host.ts";
import { type Options, toNumber } from "./options.ts";
import { breakdown, strengthLine, toJson } from "./report.ts";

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
  /** Something else that --force let through. */
  readonly warning?: string | undefined;
  /** What this strength is enough for. */
  readonly goodFor?: string | undefined;
  /** Shown under the strength. */
  readonly notes?: readonly string[] | undefined;
  creditLine?(credit: Credit): string;
  make(random: RandomSource): Made;
}

/** Makes passphrases, then says how strong they are. The same for every mode. */
export function generate(plan: Plan, options: Options, tinsel: boolean, host: Host): void {
  if (options.json && options.copy) {
    throw new SettingsError("--json prints the passphrase and --copy doesn't, so pick one");
  }
  const count = wholeNumber("Count", toNumber(options.count) ?? 1, 1, MAX_COUNT);
  const made = Array.from({ length: count }, () => plan.make(host.random));

  if (options.json) host.stdout(toJson(plan, made));
  else show(plan, made, options, tinsel, host);

  // Even when piped: whoever used --force should know what it let through.
  const warnings = [
    plan.belowFloor ? `below the ${FLOOR_BITS}-bit minimum, so this is easy to guess` : undefined,
    plan.warning,
  ];
  for (const warning of warnings) {
    if (warning !== undefined) host.stderr(`${host.style("yellow", `Warning: ${warning}.`)}\n`);
  }
}

function show(
  plan: Plan,
  made: readonly Made[],
  options: Options,
  tinsel: boolean,
  host: Host,
): void {
  const count = made.length;
  // Copy first: if that fails, nothing should look as if it had worked.
  if (options.copy) host.copy(made.map(({ passphrase }) => passphrase).join("\n"));
  const banner = hatch({ type: "start", now: host.now }, { tinsel }).join("\n");
  if (banner !== "") host.stderr(`${host.style("dim", banner)}\n\n`);
  if (options.copy) {
    // No credits: who says it and where gives most of a line away to anyone watching.
    if (host.interactive) host.stderr(copiedLine(count, tinsel));
  } else {
    for (const { passphrase, credits = [] } of made) {
      host.stdout(`${passphrase}\n`);
      if (!host.interactive || !plan.creditLine) continue;
      for (const credit of credits) {
        host.stderr(`${host.style("dim", `  ${plan.creditLine(credit)}`)}\n`);
      }
    }
  }

  const explain = options.explain || options["feats-of-strength"];
  const report = { tinsel, count };
  if (host.interactive) host.stderr("\n");
  if (host.interactive || explain) host.stderr(strengthLine(plan, report, host));
  if (host.interactive) for (const note of plan.notes ?? []) host.stderr(`${note}\n`);
  if (explain) host.stderr(`\n${breakdown(plan.strength, report, host)}`);
}

function copiedLine(count: number, tinsel: boolean): string {
  const what = count === 1 ? "it" : `all ${count}`;
  const cheer = hatch({ type: "copied" }, { tinsel }).map((line) => `${line} `);
  return `${cheer.join("")}Copied ${what} to the clipboard, where it stays until you copy something else.\n`;
}
