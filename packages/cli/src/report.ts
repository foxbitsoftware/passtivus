import {
  hatch,
  type Strength,
  type Tier,
  tierFor,
  type WordsRecipe,
  wholeBits,
} from "@passtivus/core";
import type { Host, Style } from "./host.ts";

const TIER_STYLES: Record<Tier, Style> = {
  refused: "red",
  weak: "yellow",
  fair: "cyan",
  strong: "green",
  "very strong": "green",
};

export interface ReportOptions {
  readonly tinsel: boolean;
  /** How many passphrases were made with the same settings. */
  readonly count: number;
}

/** One line, such as "72 bits · Spongeworthy (strong)". */
export function strengthLine(
  { strength, belowFloor }: Pick<WordsRecipe, "strength" | "belowFloor">,
  { tinsel, count }: ReportOptions,
  host: Host,
): string {
  const tier = tierFor(strength.bits);
  const [showName] = hatch({ type: "result", tier }, { tinsel });
  const plain = belowFloor ? "too weak" : tier;
  const name = showName === undefined ? plain : `${showName} (${plain})`;
  const bits = `${wholeBits(strength.bits)} bits${count > 1 ? " each" : ""}`;
  return `${bits} · ${host.style(TIER_STYLES[tier], name)}\n`;
}

/** What each part of the recipe adds, for --explain. */
export function breakdown(
  strength: Strength,
  { tinsel, count }: ReportOptions,
  host: Host,
): string {
  const [title = "Strength"] = hatch({ type: "explain" }, { tinsel });
  const parts = strength.parts.map((part) => ({
    label: part.label,
    bits: tenths(part.bits).toFixed(1),
  }));
  const width = Math.max(...parts.map((part) => part.bits.length));
  const lines = [
    host.style("cyan", title),
    ...parts.map((part) => `  ${part.bits.padStart(width)} bits  ${part.label}`),
    "Guaranteed even if an attacker knows Passtivus, these settings and the word list.",
    "Every number is rounded down.",
  ];
  if (count > 1) {
    const cost = Math.ceil(Math.log2(count) * 10) / 10; // a cost, so rounded up
    lines.push(`Picking a favorite of these ${count} can cost up to ${cost.toFixed(1)} bits.`);
  }
  return `${lines.join("\n")}\n`;
}

/** The --json document. Its numbers match the ones shown as text. */
export function toJson(
  { strength, belowFloor }: Pick<WordsRecipe, "strength" | "belowFloor">,
  passphrases: readonly string[],
): string {
  const document = {
    mode: "words",
    bits: wholeBits(strength.bits),
    tier: tierFor(strength.bits),
    belowFloor,
    parts: strength.parts.map(({ kind, label, bits }) => ({ kind, label, bits: tenths(bits) })),
    // Objects, not strings, so phrase mode can add credits without breaking anyone.
    results: passphrases.map((passphrase) => ({ passphrase })),
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/** Rounded down to one decimal, so no part is ever overstated. */
function tenths(bits: number): number {
  return Math.floor(bits * 10) / 10;
}
