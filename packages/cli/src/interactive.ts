import { hatch, SettingsError } from "@passtivus/core";
import { ClipboardError } from "./clipboard.ts";
import {
  copiedLine,
  creditLines,
  type Made,
  maskedLines,
  type Plan,
  warnings,
} from "./generate.ts";
import type { Host } from "./host.ts";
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
  host.stdout(`${kept.made.passphrase}\n`);
  host.stderr(
    `${creditLines(plan, kept.made, tinsel, host)}\n${about(plan, options, kept, tinsel, host)}`,
  );
}

interface Choice {
  readonly made: Made;
  /** How many there have been so far, this one included. */
  readonly seen: number;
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
  let news = "";
  const banner = hatch({ type: "start", now: host.now }, { tinsel }).map(
    (line) => `${host.style("dim", line)}\n\n`,
  );

  while (true) {
    const { made } = choice;
    const keys = `space: another · enter: keep · c: copy · m: ${hidden ? "show" : "mask"} · r: rehearse · q: quit`;
    host.stdout(
      [
        CLEAR,
        ...banner,
        hidden
          ? `${maskedLines(plan, [made], tinsel).join("\n")}\n`
          : `${made.passphrase}\n${creditLines(plan, made, tinsel, host)}`,
        `\n${about(plan, options, choice, tinsel, host)}`,
        news === "" ? "" : `\n${news}\n`,
        `\n${host.style("dim", keys)}\n`,
      ].join(""),
    );
    news = "";
    switch ((await host.readKey()).toLowerCase()) {
      case " ":
        choice = { made: plan.make(host.random), seen: choice.seen + 1 };
        break;
      case ENTER:
        if (!hidden) return choice;
        // Keeping it prints it, for whoever is watching to read.
        news = "Keeping it would show it. Press c to copy it instead, or m to show it first.";
        break;
      case "c":
        news = await copy(made, tinsel, host);
        break;
      case "m":
      case "y": // for yada
        hidden = !hidden;
        break;
      case "r":
        host.stdout(CLEAR);
        news = await practice(made, host);
        break;
      case "q":
      case "\x1b": // Escape
        return undefined;
    }
  }
}

/** What goes for every one of them, and what choosing between them costs. */
function about(
  plan: Plan,
  options: Options,
  { seen }: Choice,
  tinsel: boolean,
  host: Host,
): string {
  const cost = seen > 1 ? [favoriteLine(seen)] : [];
  const lines = [...cost, ...hatch({ type: "rerolled", times: seen - 1 }, { tinsel })];
  return [
    describePlan(plan, options, { tinsel, count: 1 }, host),
    ...[...lines, ...warnings(plan, host)].map((line) => `${line}\n`),
  ].join("");
}

async function copy({ passphrase }: Made, tinsel: boolean, host: Host): Promise<string> {
  try {
    return copiedLine(1, await host.copy(passphrase), tinsel);
  } catch (error) {
    if (error instanceof ClipboardError) return host.style("red", error.message);
    throw error;
  }
}

async function practice({ passphrase }: Made, host: Host): Promise<string> {
  try {
    return await rehearse(passphrase, host);
  } catch (error) {
    // Ctrl+C there only ends the practice.
    if (error instanceof CancelledError) return "";
    throw error;
  }
}
