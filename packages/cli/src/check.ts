import { hatch, type Tier, tierFor, type WordPool, wholeBits } from "@passtivus/core";
import type { Estimate } from "@passtivus/estimate";
import {
  BITS_SENT,
  bitsLeft,
  LEAKED_BITS,
  SENT,
  seen,
  timesLeaked,
  whileLookingUp,
} from "./breaches.ts";
import type { Host } from "./host.ts";
import { loadKnownLines, NoLinesError } from "./lines.ts";
import { page, type Section, sentence, TITLE, withCommand } from "./look.ts";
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
  const breaches = options["breach-check"] ? await lookUp(password, host) : undefined;
  // Loaded only here, because its word lists take a moment.
  const { createEstimator } = await import("@passtivus/estimate");
  const lines = loadKnownLines(host);
  const missing = lines instanceof NoLinesError ? lines : undefined;
  const looks = createEstimator(lines instanceof NoLinesError ? undefined : lines, own)(password);
  const estimate = breaches ? leaked(looks, breaches) : looks;

  if (options.json) {
    host.stdout(toJson(estimate, missing === undefined, breaches));
    return;
  }
  const bosco = password.toLowerCase() === "bosco" ? hatch({ type: "bosco" }, { tinsel }) : [];
  const { bits, bitsIfRandom } = estimate;
  const caveats = ["This is an estimate. Only whoever made a password can know its real strength."];
  if (bitsIfRandom !== undefined) {
    const random = wholeBits(bitsIfRandom);
    caveats.push(`If a password generator picked every character, it's about ${random} bits.`);
  }
  if (breaches === 0) {
    caveats.push(
      "It isn't in any breach that Have I Been Pwned knows of.",
      "That alone doesn't make it strong.",
      `Looking it up sent ${SENT} characters of its hash.`,
      `Against anyone who sees them, it's worth up to ${BITS_SENT} bits less.`,
    );
  }
  const weak = bits < 60 && bitsIfRandom === undefined;
  const report = [
    bosco,
    breaches ? hatch({ type: "leaked" }, { tinsel }) : [],
    [strengthLine(bits, plainName(tierFor(bits)), { tinsel, count: 1, about: true }, host)],
    ...problems(estimate, tinsel, host),
    caveats,
    missing
      ? [
          `${sentence(missing.problem)}, so it didn't look for them.`,
          withCommand(missing.advice, host),
        ]
      : [],
    weak ? [withCommand("For a stronger one, use: passtivus big-salad", host)] : [],
  ];
  host.stdout(page(report, host));
}

/** Someone who thinks that it's stuck could type the password again, so nothing they type shows. */
function lookUp(password: string, host: Host): Promise<number> {
  return whileLookingUp(1, host, () =>
    host.keyboard
      ? host.undisturbed((signal) => timesLeaked(password, host, signal))
      : timesLeaked(password, host),
  );
}

/** What someone else has, attackers have, however random it looks. */
type Checked = Pick<Estimate, "bits" | "bitsIfRandom"> & {
  readonly grievances: readonly { readonly kind: string; readonly text: string }[];
};

function leaked({ bits, grievances }: Estimate, breaches: number): Checked {
  const text = `It has leaked (${seen(breaches)}). Attackers try those early: don't use it.`;
  return {
    bits: Math.min(bits, LEAKED_BITS),
    grievances: [{ kind: "leaked", text }, ...grievances],
  };
}

function problems({ grievances }: Checked, tinsel: boolean, host: Host): Section[] {
  if (grievances.length === 0) return [];
  const [title = "What's wrong with it"] = hatch({ type: "grievances" }, { tinsel });
  const mark = tinsel ? host.style("red", "✗") : "-";
  return [[host.style(TITLE, title)], grievances.map(({ text }) => `${mark} ${text}`)];
}

/** Nothing is refused here, so the lowest tier needs another name. */
function plainName(tier: Tier): string {
  return tier === "refused" ? "too weak" : tier;
}

function toJson(
  { bits, bitsIfRandom, grievances }: Checked,
  linesKnown: boolean,
  breaches: number | undefined,
): string {
  const document = {
    mode: "check",
    estimate: true,
    bits: wholeBits(bits),
    tier: tierFor(bits),
    ...(bitsIfRandom === undefined ? {} : { bitsIfRandom: wholeBits(bitsIfRandom) }),
    grievances,
    /** The second is against someone who saw what was sent. */
    ...(breaches === undefined ? {} : { breaches, bitsAfterLookup: bitsLeft(bits) }),
    /** Whether it looked for lines from the show. */
    linesKnown,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}
