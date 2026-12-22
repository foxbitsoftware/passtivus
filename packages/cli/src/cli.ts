import { hatch, type RefusalReason, RefusedError, SettingsError } from "@passtivus/core";
import { check } from "./check.ts";
import { ClipboardError } from "./clipboard.ts";
import { generate } from "./generate.ts";
import { helpText } from "./help.ts";
import type { Host } from "./host.ts";
import { interactive } from "./interactive.ts";
import { NoLinesError } from "./lines.ts";
import {
  type Command,
  checkOptionsFor,
  type Options,
  parseOptions,
  withAliases,
} from "./options.ts";
import { CancelledError } from "./password.ts";
import { phrasePlan } from "./phrase.ts";
import { pools } from "./pools.ts";
import { rehearseCommand } from "./rehearse.ts";
import { suggest } from "./suggest.ts";
import { wordsPlan } from "./words.ts";

/** Exit codes (PLAN.md §6): 0 OK, 1 error, 2 refused as too weak. */
export const EXIT = { ok: 0, error: 1, refused: 2 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** What can be typed, and the command it runs. */
const COMMANDS: ReadonlyMap<string, Command> = new Map([
  ["phrase", "phrase"],
  ["regift", "phrase"],
  ["words", "words"],
  ["gen", "words"],
  ["check", "check"],
  ["airing", "check"],
  ["rehearse", "rehearse"],
  ["pools", "pools"],
  ["festivus", "festivus"],
]);

/** These ask for a password, so whatever is typed after them is probably that. */
const ASKS: ReadonlySet<Command | undefined> = new Set<Command>(["check", "rehearse"]);

/** Mistakes and missing pieces that a message can explain. Anything else is a bug. */
const EXPECTED = [SettingsError, ClipboardError, NoLinesError];

/** How to get past a refusal, besides --force. */
const STRONGER: Partial<Record<Command, string>> = {
  phrase: "more digits or symbols, --place random or --lines 2",
  words: "more words, digits or symbols",
};

/** The same, where only one thing helps. More lines don't make a bare one any less bare. */
const INSTEAD: Partial<Record<RefusalReason, string>> = {
  bare: "at least one digit or symbol",
  "run together": 'capitals, or a separator such as --sep "-"',
};

/** Runs one command line and returns the exit code. */
export async function run(argv: readonly string[], outside: Host): Promise<ExitCode> {
  let options: Options;
  let positionals: string[];
  try {
    ({ values: options, positionals } = parseOptions(argv));
  } catch (error) {
    const asking = argv.find((arg) => ASKS.has(COMMANDS.get(arg)));
    if (asking !== undefined) return passwordTyped(asking, outside);
    // Node's advice after an unknown option is about arguments we don't take. Some of
    // its other messages end in a period already.
    const [message = ""] = (error as Error).message.split(/\. To specify a positional|\.$/);
    return fail(`${message}. Try --help.`, outside);
  }

  // Tinsel is for people: piped output never has any (PLAN.md §10).
  const tinsel = outside.interactive && !options["no-tinsel"];
  const host: Host = tinsel ? outside : { ...outside, style: (_style, text) => text };
  if (options.version) {
    host.stdout(`${host.version}\n`);
    return EXIT.ok;
  }
  if (options.help) {
    host.stdout(helpText(tinsel));
    return EXIT.ok;
  }

  const [typed = "phrase", extra] = positionals;
  const command = COMMANDS.get(typed);
  if (command === undefined) return unknownCommand(typed, tinsel, host);
  // They take no option with a value, so "-secret" isn't one, though it reads as --sep.
  const hasValue = Object.values(options).some((value) => typeof value === "string");
  if (ASKS.has(command) && (extra !== undefined || hasValue)) return passwordTyped(typed, host);
  if (extra !== undefined) {
    return fail(`"${typed}" doesn't take arguments, but got "${extra}". Try --help.`, host);
  }
  try {
    checkOptionsFor(command, options);
    options = withAliases(options);
    const make = options.interactive ? interactive : generate;
    switch (command) {
      case "phrase": {
        const plan = phrasePlan(options, { regifted: typed === "regift", tinsel }, host);
        await make(plan, options, tinsel, host);
        break;
      }
      case "words":
        await make(wordsPlan(options), options, tinsel, host);
        break;
      case "check":
        await check(options, tinsel, host);
        break;
      case "rehearse":
        await rehearseCommand(host);
        break;
      case "pools":
        pools(options, host);
        break;
      case "festivus":
        // Asked for by name, so it shows even with --no-tinsel. The pole has none anyway.
        host.stdout(`${hatch({ type: "festivus" }, { tinsel: true }).join("\n")}\n`);
        break;
    }
    return EXIT.ok;
  } catch (error) {
    if (error instanceof RefusedError) return refuse(error, command, tinsel, host);
    if (error instanceof CancelledError) {
      return fail(["cancelled", ...hatch({ type: "cancelled" }, { tinsel })].join(". "), host);
    }
    if (EXPECTED.some((type) => error instanceof type)) return fail((error as Error).message, host);
    throw error;
  }
}

function fail(message: string, host: Host): ExitCode {
  host.stderr(`passtivus: ${message}\n`);
  return EXIT.error;
}

/** What follows `check` or `rehearse` is probably the password, so this never repeats any of it. */
function passwordTyped(command: string, host: Host): ExitCode {
  return fail(
    `"${command}" asks for the password itself. One typed as part of a command is saved in ` +
      "your shell's history, so clear it from there. For options, try --help.",
    host,
  );
}

function refuse(error: RefusedError, command: Command, tinsel: boolean, host: Host): ExitCode {
  for (const line of hatch({ type: "refused" }, { tinsel })) {
    host.stderr(`${host.style("red", line)}\n`);
  }
  const instead = INSTEAD[error.reason] ?? STRONGER[command];
  host.stderr(`passtivus: ${error.message}. Use ${instead}, or --force to get it anyway.\n`);
  return EXIT.refused;
}

function unknownCommand(command: string, tinsel: boolean, host: Host): ExitCode {
  const close = suggest(command, [...COMMANDS.keys()]);
  if (close === undefined) return fail(`unknown command "${command}". Try --help.`, host);
  const joke = hatch({ type: "mistyped" }, { tinsel }).map((line) => ` ${line}`);
  return fail(`unknown command "${command}". Did you mean "${close}"?${joke.join("")}`, host);
}
