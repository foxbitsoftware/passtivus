import { hatch, SettingsError } from "@passtivus/core";
import { breachLines, costLines, LookupError, lookingUp, timesLeaked } from "./breaches.ts";
import { ClipboardError } from "./clipboard.ts";
import {
  copiedLines,
  creditLines,
  type Made,
  maskedText,
  type Plan,
  warnings,
} from "./generate.ts";
import type { Host } from "./host.ts";
import {
  badge,
  hasRoomToDraw,
  keyHints,
  layOut,
  paintPassphrase,
  poster,
  rowsOf,
  type Section,
  wordmark,
} from "./look.ts";
import type { Options } from "./options.ts";
import { CancelledError } from "./password.ts";
import { rehearse } from "./rehearse.ts";
import { describePlan, favoriteLine } from "./report.ts";
import { CLEAR, ENTER } from "./terminal.ts";

/**
 * Shows one passphrase at a time, until there's one worth keeping. It all happens on a screen
 * of its own, so the ones that weren't don't stay behind in the terminal.
 */
export async function interactive(
  plan: Plan,
  options: Options,
  tinsel: boolean,
  host: Host,
): Promise<void> {
  if (options.copy) throw new SettingsError("To copy with --interactive, press c instead");
  const other = (["count", "json"] as const).find((name) => options[name] !== undefined);
  if (other !== undefined) {
    throw new SettingsError(`--interactive shows one at a time, so --${other} doesn't go with it`);
  }
  if (!host.interactive || !host.keyboard) {
    throw new SettingsError("--interactive needs a terminal, not a pipe");
  }
  const kept = await host.fullScreen(() => choose(plan, options, tinsel, host));
  if (kept === undefined) return;
  host.stderr("\n");
  host.stdout(`${paintPassphrase(kept.made.passphrase, plan.separator, host)}\n`);
  host.stderr(
    [
      layOut([creditLines(plan, kept.made, tinsel, host)], host),
      layOut(
        [...about(plan, options, kept, tinsel, host), lookupLines(plan, kept, tinsel, host)],
        host,
      ),
      "",
    ].join("\n"),
  );
}

interface Choice {
  readonly made: Made;
  /** How many there have been so far, this one included. */
  readonly seen: number;
  /** Whether it was looked up, or at least tried. If that worked, `made` has the answer. */
  readonly asked?: boolean;
}

/** Returns the one to keep, or undefined if there's none. */
async function choose(
  plan: Plan,
  options: Options,
  tinsel: boolean,
  host: Host,
): Promise<Choice | undefined> {
  let choice: Choice = { made: plan.make(host.random), seen: 1 };
  let hidden = options.mask === true;
  /** What the last key did, if that doesn't show by itself. */
  let news: Section = [];

  const draw = () => {
    const { made } = choice;
    const keys = [
      ["space", "another"],
      ["enter", "keep"],
      ["c", "copy"],
      ["m", hidden ? "show" : "mask"],
      ["r", "rehearse"],
      ...(options["breach-check"] ? [["o", "out there?"] as const] : []),
      ["q", "quit"],
    ] as const;
    const shown = hidden
      ? maskedText(plan, [made], tinsel, host)
      : `${paintPassphrase(made.passphrase, plan.separator, host)}\n`;
    const credits = hidden ? [] : creditLines(plan, made, tinsel, host);
    const details = about(plan, options, choice, tinsel, host);
    const found = lookupLines(plan, choice, tinsel, host);
    const hints = keyHints(keys, host);
    const body = `${shown}${layOut([credits], host)}\n${layOut([...details, found, news, [hints]], host)}`;
    const fitting = [`\n${headerFor(tinsel, host)}${body}`, body].find(
      (text) => rowsOf(text, host) <= host.rows,
    );
    const lines = [...credits, ...details.flat()];
    host.stdout(CLEAR + (fitting ?? squeeze(shown, lines, [...found, ...news, hints], host)));
  };

  while (true) {
    const { made } = choice;
    draw();
    news = [];
    switch ((await host.readKey()).toLowerCase()) {
      case " ":
        choice = { made: plan.make(host.random), seen: choice.seen + 1 };
        break;
      case ENTER:
        if (!hidden) return choice;
        // Keeping it prints it, for whoever is watching to read.
        news = ["Keeping it would show it. Press c to copy it instead, or m to show it first."];
        break;
      case "c":
        news = await copy(made, tinsel, host);
        break;
      case "m":
      case "y": // for yada
        hidden = !hidden;
        break;
      case "o":
        // Only the ones that are worth asking about: each time gives a little away.
        if (options["breach-check"] && made.breaches === undefined) {
          news = [lookingUp(1)];
          draw();
          ({ choice, news } = await lookUp(choice, host));
        }
        break;
      case "r":
        host.stdout(CLEAR);
        news = await practice(made, tinsel, host);
        break;
      case "q":
      case "\x1b": // Escape
        return undefined;
    }
  }
}

/**
 * For when it doesn't all fit: no blank lines, and only as many of `lines` as there's room for.
 * Otherwise the passphrase would scroll off the top, and this screen can't scroll back.
 */
function squeeze(shown: string, lines: Section, last: Section, host: Host): string {
  const end = layOut([last], host);
  const room = Math.max(host.rows - rowsOf(shown + end, host), 0);
  const kept = layOut([lines], host)
    .split(/(?<=\n)/)
    .slice(0, room);
  return shown + kept.join("") + end;
}

/** Below this many rows, the wordmark would leave too little room for the rest. */
const TALL = 32;

function headerFor(tinsel: boolean, host: Host): string {
  const [banner] = hatch({ type: "start", now: host.now }, { tinsel });
  if (banner === undefined) return "";
  const lines = poster(banner, host);
  const header =
    lines.length > 1 // On Festivus, the pole stands by itself.
      ? [lines]
      : host.rows < TALL || !hasRoomToDraw(tinsel, host)
        ? [[`${badge(host)}  ${lines[0]}`]]
        : [wordmark(host), lines];
  return `${layOut(header, host)}\n`;
}

/** What goes for every one of them, and what choosing between them costs. */
function about(
  plan: Plan,
  options: Options,
  { seen }: Choice,
  tinsel: boolean,
  host: Host,
): Section[] {
  const cost = seen > 1 ? [favoriteLine(seen)] : [];
  return [
    ...describePlan(plan, options, { tinsel, count: 1 }, host),
    [...cost, ...hatch({ type: "rerolled", times: seen - 1 }, { tinsel })],
    warnings(plan, host),
  ];
}

async function copy({ passphrase }: Made, tinsel: boolean, host: Host): Promise<Section> {
  try {
    return copiedLines(1, await host.copy(passphrase), tinsel, host);
  } catch (error) {
    if (error instanceof ClipboardError) return [host.style("red", error.message)];
    throw error;
  }
}

/** Notes what the lookup found, or says what went wrong. */
async function lookUp(choice: Choice, host: Host): Promise<{ choice: Choice; news: Section }> {
  const { made } = choice;
  const asked = { ...choice, asked: true };
  try {
    const breaches = await host.undisturbed((signal) => timesLeaked(made.passphrase, host, signal));
    return { choice: { ...asked, made: { ...made, breaches } }, news: [] };
  } catch (error) {
    if (error instanceof LookupError) {
      return { choice: asked, news: [host.style("red", `${error.message}.`)] };
    }
    // Ctrl+C there only ends the lookup.
    if (error instanceof CancelledError) return { choice: asked, news: [] };
    throw error;
  }
}

/** What a lookup found, and what it cost. One that failed can have cost just as much. */
function lookupLines(plan: Plan, { made, asked }: Choice, tinsel: boolean, host: Host): Section {
  if (made.breaches !== undefined) return breachLines(plan, [made], tinsel, host);
  return asked ? costLines(plan, 1, "Trying to look it up may have sent") : [];
}

async function practice({ passphrase }: Made, tinsel: boolean, host: Host): Promise<Section> {
  try {
    return [await rehearse(passphrase, tinsel, host)];
  } catch (error) {
    // Ctrl+C there only ends the practice.
    if (error instanceof CancelledError) return [];
    throw error;
  }
}
