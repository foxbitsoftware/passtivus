/**
 * Looks passwords up in Pwned Passwords, Have I Been Pwned's list of leaked ones. The only code
 * that goes online, and only for --out-there (PLAN.md §5, "Going online").
 */
import { createHash } from "node:crypto";
import { hatch, wholeBits } from "@passtivus/core";
import type { Made, Plan } from "./generate.ts";
import type { Host } from "./host.ts";
import type { Section } from "./look.ts";

const API = "https://api.pwnedpasswords.com/range/";
const PATIENCE = 10_000;
/** How many to look up at the same time. */
const AT_ONCE = 10;

/** How much of the hash is sent, in hexadecimal characters, and what that gives away. */
const SENT = 5;
const BITS_SENT = SENT * 4;

/** A leaked password is worth one pick from the list at most: it has about 2^30.9 of them. */
export const LEAKED_BITS = 31;

/** It couldn't be looked up. That must never pass for "not found". */
export class LookupError extends Error {
  constructor(reason: string) {
    super(
      `Couldn't look anything up: Have I Been Pwned ${reason}. ` +
        "Everything else works offline, without --out-there",
    );
    this.name = "LookupError";
  }
}

/** How many times a password was in a breach: 0 if it's in none that the service knows of. */
export async function timesLeaked(password: string, host: Host): Promise<number> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const answer = await host.leakedHashes(hash.slice(0, SENT));
  let times = 0;
  // All of it is checked, so that a web page that took its place isn't taken for a list.
  for (const line of answer.trimEnd().split(/\r?\n/)) {
    const [, rest, count] = /^([0-9A-F]{35}):(\d+)$/i.exec(line) ?? [];
    if (rest === undefined) throw new LookupError("gave an answer that isn't a list of hashes");
    if (rest.toUpperCase() === hash.slice(SENT)) times = Number(count); // 0 for filler
  }
  return times;
}

/** Looks up everything that was made. */
export async function withBreaches(made: readonly Made[], host: Host): Promise<Made[]> {
  const checked: Made[] = [];
  for (let i = 0; i < made.length; i += AT_ONCE) {
    const batch = made.slice(i, i + AT_ONCE).map(async (each) => ({
      ...each,
      breaches: await timesLeaked(each.passphrase, host),
    }));
    checked.push(...(await Promise.all(batch)));
  }
  return checked;
}

/** What the lookup found, and what it cost. */
export function breachLines(
  { strength }: Plan,
  made: readonly Made[],
  tinsel: boolean,
  host: Host,
): Section {
  const many = made.length > 1;
  const leaked = made.flatMap(({ breaches = 0 }, i) => {
    const which = many ? `number ${i + 1} of these ${made.length}` : "this one";
    const warning = `Warning: ${which} has leaked (${seen(breaches)}). Don't use it.`;
    return breaches > 0 ? [host.style("yellow", warning)] : [];
  });
  const none = many ? `None of these ${made.length} is` : "It isn't";
  return [
    ...(leaked.length > 0
      ? [...hatch({ type: "leaked" }, { tinsel }), ...leaked]
      : [`${none} in any breach that Have I Been Pwned knows of.`]),
    ...(leaked.length < made.length
      ? [
          `That sent ${SENT} characters of ${many ? "each" : "its"} hash.`,
          `Anyone who sees them has ${left(strength.bits)} left to guess${many ? " for each" : ""}.`,
        ]
      : []),
  ];
}

/** Such as "seen 12 times". */
export function seen(count: number): string {
  return count === 1 ? "seen once" : `seen ${count.toLocaleString("en-US")} times`;
}

function left(bits: number): string {
  const rest = wholeBits(Math.max(bits - BITS_SENT, 0));
  if (rest === 0) return "almost nothing";
  return `about ${rest} ${rest === 1 ? "bit" : "bits"}`;
}

/** `Host.leakedHashes` for real. The request says nothing about Passtivus, on purpose. */
export async function fetchLeakedHashes(
  start: string,
  { api = API, patience = PATIENCE } = {},
): Promise<string> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(api + start, {
      headers: { "Add-Padding": "true" }, // so that its size doesn't tell which part it is
      redirect: "error",
      signal: AbortSignal.timeout(patience),
    });
    text = await response.text();
  } catch (error) {
    const { name, cause } = error as Error;
    if (name === "TimeoutError") throw new LookupError("took too long to answer");
    const { code } = (cause ?? {}) as NodeJS.ErrnoException;
    throw new LookupError(`couldn't be reached${code === undefined ? "" : ` (${code})`}`);
  }
  if (response.status !== 200) throw new LookupError(`answered with an error (${response.status})`);
  return text;
}
