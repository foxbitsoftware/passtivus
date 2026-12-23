/**
 * Looks passwords up in Pwned Passwords, Have I Been Pwned's list of leaked ones. The only code
 * that goes online, and only for --out-there (PLAN.md §5, "Going online").
 */
import { createHash } from "node:crypto";
import { hatch, wholeBits } from "@passtivus/core";
import type { Made, Plan } from "./generate.ts";
import type { Host } from "./host.ts";
import { layOut, MARGIN, type Section } from "./look.ts";

const API = "https://api.pwnedpasswords.com/range/";
const PATIENCE = 10_000;
/** How many to look up at the same time. */
const AT_ONCE = 10;

/** How much of the hash is sent, in hexadecimal characters, and what that gives away. */
export const SENT = 5;
export const BITS_SENT = SENT * 4;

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
export async function timesLeaked(
  password: string,
  host: Host,
  signal?: AbortSignal,
): Promise<number> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const answer = await host.leakedHashes(hash.slice(0, SENT), signal);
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
  const stop = new AbortController();
  const checked: Made[] = [];
  try {
    for (let i = 0; i < made.length; i += AT_ONCE) {
      const batch = made.slice(i, i + AT_ONCE).map(async (each) => ({
        ...each,
        breaches: await timesLeaked(each.passphrase, host, stop.signal),
      }));
      checked.push(...(await Promise.all(batch)));
    }
  } catch (error) {
    // Those still waiting for an answer would keep the command from ending.
    stop.abort();
    throw error;
  }
  return checked;
}

/** What to say while waiting for the service, which can take a while. */
export function lookingUp(count: number): string {
  return `Looking ${count > 1 ? "them" : "it"} up…`;
}

/** Says that it's busy: on a line that's gone afterwards, or once where that can't be done. */
export async function whileLookingUp<T>(
  count: number,
  host: Host,
  work: () => Promise<T>,
): Promise<T> {
  if (!host.interactive) return work();
  if (host.redraw === undefined) {
    host.stderr(layOut([[lookingUp(count)]], host));
    return work();
  }
  host.redraw(MARGIN + lookingUp(count));
  try {
    return await work();
  } finally {
    host.redraw("");
  }
}

/** What the lookup found, and what it cost. */
export function breachLines(
  plan: Plan,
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
    ...(leaked.length < made.length ? costLines(plan, made.length, "That sent") : []),
  ];
}

/** What a lookup gave away. It starts with `sent`, since one that failed may not have. */
export function costLines({ strength }: Plan, count: number, sent: string): Section {
  const many = count > 1;
  const rest = bitsLeft(strength.bits);
  const left = rest === 0 ? "almost nothing" : `about ${rest} ${rest === 1 ? "bit" : "bits"}`;
  return [
    `${sent} ${SENT} characters of ${many ? "each" : "its"} hash.`,
    `Anyone who sees them has ${left} left to guess${many ? " for each" : ""}.`,
  ];
}

/** What's left of a password's strength against someone who saw what was sent. */
export function bitsLeft(bits: number): number {
  return wholeBits(Math.max(bits - BITS_SENT, 0));
}

/** Such as "seen 12 times". */
export function seen(count: number): string {
  return count === 1 ? "seen once" : `seen ${count.toLocaleString("en-US")} times`;
}

interface Asking {
  readonly api?: string;
  readonly patience?: number;
  /** Aborted when nobody needs the answer anymore. */
  readonly signal?: AbortSignal | undefined;
}

/** `Host.leakedHashes` for real. The request says nothing about Passtivus, on purpose. */
export async function fetchLeakedHashes(
  start: string,
  { api = API, patience = PATIENCE, signal }: Asking = {},
): Promise<string> {
  const stop = new AbortController();
  const cancel = () => stop.abort();
  const late = setTimeout(() => stop.abort(new LookupError("took too long to answer")), patience);
  signal?.addEventListener("abort", cancel);
  let response: Response;
  let text: string;
  try {
    response = await fetch(api + start, {
      headers: { "Add-Padding": "true" }, // so that its size doesn't tell which part it is
      redirect: "error",
      signal: stop.signal,
    });
    text = await response.text();
  } catch (error) {
    if (error instanceof LookupError) throw error;
    const { code } = ((error as Error).cause ?? {}) as NodeJS.ErrnoException;
    throw new LookupError(`couldn't be reached${code === undefined ? "" : ` (${code})`}`);
  } finally {
    clearTimeout(late);
    signal?.removeEventListener("abort", cancel);
  }
  if (response.status !== 200) throw new LookupError(`answered with an error (${response.status})`);
  return text;
}
