import { hatch, type Tier, tierFor, type WordPool, wholeBits } from "@passtivus/core";
import type { Estimate } from "@passtivus/estimate";
import type { Host } from "./host.ts";
import { loadKnownLines } from "./lines.ts";
import { page, type Section, TITLE, withCommand } from "./look.ts";
import type { Options } from "./options.ts";
import { askFor, onePassword } from "./password.ts";
import { strengthLine } from "./report.ts";

/** The check command: how strong an existing password looks, and what's wrong with it. */
export async function check(
  options: Options,
  own: WordPool | undefined,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  const password = onePassword(await askFor("Password", host));
  // Loaded only here, because its word lists take a moment.
  const { createEstimator } = await import("@passtivus/estimate");
  const lines = loadKnownLines(host);
  const estimate = createEstimator(lines, own)(password);

  if (options.json) {
    host.stdout(toJson(estimate, lines !== undefined));
    return;
  }
  const bosco = password.toLowerCase() === "bosco" ? hatch({ type: "bosco" }, { tinsel }) : [];
  const { bits, bitsIfRandom } = estimate;
  const caveats = ["This is an estimate. Only whoever made a password can know its real strength."];
  if (bitsIfRandom !== undefined) {
    const random = wholeBits(bitsIfRandom);
    caveats.push(`If a password generator picked every character, it's about ${random} bits.`);
  }
  if (lines === undefined) {
    caveats.push(
      "This copy was built without the lines from the show, so it didn't look for them.",
    );
  }
  const weak = bits < 60 && bitsIfRandom === undefined;
  const report = [
    bosco,
    [strengthLine(bits, plainName(tierFor(bits)), { tinsel, count: 1, about: true }, host)],
    ...problems(estimate, tinsel, host),
    caveats,
    weak ? [withCommand("For a stronger one, use: passtivus words", host)] : [],
  ];
  host.stdout(page(report, host));
}

function problems({ grievances }: Estimate, tinsel: boolean, host: Host): Section[] {
  if (grievances.length === 0) return [];
  const [title = "What's wrong with it"] = hatch({ type: "grievances" }, { tinsel });
  const mark = tinsel ? host.style("red", "✗") : "-";
  return [[host.style(TITLE, title)], grievances.map(({ text }) => `${mark} ${text}`)];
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
