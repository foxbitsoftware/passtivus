import { hatch, type Strength, type StrengthPart, tierFor, wholeBits } from "@passtivus/core";
import { bitsLeft } from "./breaches.ts";
import type { Made, Plan } from "./generate.ts";
import type { Host, Style } from "./host.ts";
import { hasRoomToDraw, meter, type Section, TIER_STYLES, TITLE, withCommand } from "./look.ts";
import type { Options } from "./options.ts";

export interface ReportOptions {
  readonly tinsel: boolean;
  /** How many passphrases were made with the same settings. */
  readonly count: number;
}

/** The eggs that go by the name an option was asked for with. */
const NAMED = ["close-talker", "low-talker", "no-double-dip"] as const;

/** Everything there is to say about a plan, whichever passphrase it makes. */
export function describePlan(
  plan: Plan,
  options: Options,
  report: ReportOptions,
  host: Host,
): Section[] {
  const { interactive } = host;
  const { tinsel, count } = report;
  const { strength, belowFloor, goodFor, notes = [], advice } = plan;
  const jokes = [
    ...NAMED.filter((name) => options[name]).flatMap((type) => hatch({ type }, { tinsel })),
    ...hatch({ type: "asked", bits: strength.bits }, { tinsel }),
  ];
  const tier = tierFor(strength.bits);
  const shown = strengthLine(strength.bits, belowFloor ? "too weak" : tier, report, host);
  const meaning = goodFor === undefined ? [] : [goodFor];
  return [
    interactive || options.explain ? [shown] : [],
    interactive ? [...meaning, ...notes] : [],
    interactive && advice !== undefined ? [withCommand(advice, host)] : [],
    interactive ? jokes : [],
    ...(options.explain ? breakdown(strength, { tinsel, count }, host) : []),
  ];
}

/** Such as "22 bits · Shrinkage (weak)", with a meter in front of it. */
export function strengthLine(
  bits: number,
  plainName: string,
  { tinsel, count, about = false }: ReportOptions & { readonly about?: boolean },
  host: Host,
): string {
  const tier = tierFor(bits);
  const [showName] = hatch({ type: "result", tier }, { tinsel });
  const name = showName === undefined ? plainName : `${showName} (${plainName})`;
  const number = `${about ? "About " : ""}${wholeBits(bits)} bits${count > 1 ? " each" : ""}`;
  return [
    hasRoomToDraw(tinsel, host) ? `${meter(bits, host)}  ` : "",
    `${host.style("bold", number)} · ${host.style(TIER_STYLES[tier], name)}`,
  ].join("");
}

/** What's added at random has the color that digits and symbols have in the passphrase. */
const PART_STYLES: Partial<Record<StrengthPart["kind"], Style>> = {
  digits: "magenta",
  symbols: "magenta",
  spots: "magenta",
  caps: "magenta",
  overlap: "red",
};
const STEPS = 20;

/** What each part of the recipe adds, for --feats-of-strength. */
function breakdown({ parts }: Strength, { tinsel, count }: ReportOptions, host: Host): Section[] {
  const [title = "Strength"] = hatch({ type: "explain" }, { tinsel });
  const numbers = parts.map((part) => tenths(part.bits).toFixed(1));
  const width = Math.max(...numbers.map(({ length }) => length));
  const bars = hasRoomToDraw(tinsel, host) ? steps(parts, host).map((step) => `${step}  `) : [];
  return [
    [host.style(TITLE, title)],
    parts.map(({ label }, i) => `${numbers[i]?.padStart(width)} bits  ${bars[i] ?? ""}${label}`),
    [
      "Guaranteed even if an attacker knows Passtivus, these settings and every list.",
      "Every number is rounded down.",
      ...(count > 1 ? [favoriteLine(count)] : []),
    ],
  ];
}

/** A bar for each part that starts where the one before it ended, as they add up. */
function steps(parts: readonly StrengthPart[], host: Host): string[] {
  let sum = 0;
  const spans = parts.map(({ bits }) => {
    const before = sum;
    sum += bits;
    return [Math.max(Math.min(before, sum), 0), Math.max(before, sum, 0)] as const;
  });
  // It can all be worth nothing: a single line to pick from, and --force.
  const scale = STEPS / (Math.max(...spans.map(([, to]) => to)) || 1);
  return parts.map(({ kind }, i) => {
    const [from = 0, to = 0] = spans[i] ?? [];
    const start = Math.min(Math.round(from * scale), STEPS - 1);
    const end = Math.max(Math.round(to * scale), start + 1); // so that each one shows
    const filled = host.style(PART_STYLES[kind] ?? "cyan", "█".repeat(end - start));
    return " ".repeat(start) + filled + " ".repeat(STEPS - end);
  });
}

/** What choosing costs: an attacker would guess the likeliest favorites first. */
export function favoriteLine(count: number): string {
  const cost = Math.ceil(Math.log2(count) * 10) / 10; // a cost, so rounded up
  return `Picking a favorite of these ${count} can cost up to ${cost.toFixed(1)} bits.`;
}

/** The --json document. Its numbers match the ones shown as text. */
export function toJson(
  { mode, strength, belowFloor }: Pick<Plan, "mode" | "strength" | "belowFloor">,
  made: readonly Made[],
): string {
  const lookedUp = made.some(({ breaches }) => breaches !== undefined);
  const document = {
    mode,
    bits: wholeBits(strength.bits),
    /** Against someone who saw what --out-there sent. */
    ...(lookedUp ? { bitsAfterLookup: bitsLeft(strength.bits) } : {}),
    tier: tierFor(strength.bits),
    belowFloor,
    parts: strength.parts.map(({ kind, label, bits }) => ({ kind, label, bits: tenths(bits) })),
    results: made,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** Rounded down to one decimal, so no part is ever overstated. */
export function tenths(bits: number): number {
  return Math.floor(bits * 10) / 10;
}
