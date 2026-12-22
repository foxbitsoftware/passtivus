import { hatch, type Tier, tierFor, type WordPool, wholeBits } from "@passtivus/core";
import type { Estimate } from "@passtivus/estimate";
import type { Host } from "./host.ts";
import { loadKnownLines } from "./lines.ts";
import type { Options } from "./options.ts";
import { onePassword } from "./password.ts";
import { TIER_STYLES } from "./report.ts";

/** The check command: how strong an existing password looks, and what's wrong with it. */
export async function check(
  options: Options,
  own: WordPool | undefined,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  const password = onePassword(await host.readPassword("Password (it stays hidden): "));
  // Loaded only here, because its word lists take a moment.
  const { createEstimator } = await import("@passtivus/estimate");
  const lines = loadKnownLines(host);
  const estimate = createEstimator(lines, own)(password);

  if (options.json) {
    host.stdout(toJson(estimate, lines !== undefined));
    return;
  }
  const bosco = password.toLowerCase() === "bosco" ? hatch({ type: "bosco" }, { tinsel }) : [];
  const report = [
    ...bosco.map((line) => `${line}\n`),
    summary(estimate, tinsel, host),
    ...problems(estimate, tinsel, host),
    "",
    "This is an estimate. Only whoever made a password can know its real strength.",
  ];
  if (estimate.bitsIfRandom !== undefined) {
    const bits = wholeBits(estimate.bitsIfRandom);
    report.push(`If a password generator picked every character, it's about ${bits} bits.`);
  }
  if (lines === undefined) {
    report.push("This copy was built without the lines from the show, so it didn't look for them.");
  }
  if (estimate.bits < 60 && estimate.bitsIfRandom === undefined) {
    report.push("For a stronger one, use: passtivus words");
  }
  if (host.interactive) host.stderr("\n");
  host.stdout(`${report.join("\n")}\n`);
}

/** One line, such as "About 24 bits · Shrinkage (weak)". */
function summary({ bits }: Estimate, tinsel: boolean, host: Host): string {
  const tier = tierFor(bits);
  const [showName] = hatch({ type: "result", tier }, { tinsel });
  const name = showName === undefined ? plainName(tier) : `${showName} (${plainName(tier)})`;
  return `About ${wholeBits(bits)} bits · ${host.style(TIER_STYLES[tier], name)}`;
}

function problems({ grievances }: Estimate, tinsel: boolean, host: Host): string[] {
  if (grievances.length === 0) return [];
  const [title = "What's wrong with it"] = hatch({ type: "grievances" }, { tinsel });
  return ["", host.style("cyan", title), ...grievances.map(({ text }) => `  - ${text}`)];
}

/** Nothing is refused here, so the lowest tier needs another name. */
function plainName(tier: Tier): string {
  return tier === "refused" ? "too weak" : tier;
}

function toJson({ bits, bitsIfRandom, grievances }: Estimate, linesKnown: boolean): string {
  const document = {
    mode: "check",
    estimate: true,
    bits: wholeBits(bits),
    tier: tierFor(bits),
    ...(bitsIfRandom === undefined ? {} : { bitsIfRandom: wholeBits(bitsIfRandom) }),
    grievances,
    /** Whether it looked for lines from the show. */
    linesKnown,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}
