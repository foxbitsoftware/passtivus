import { hatch, type RefusalReason, RefusedError, SettingsError } from "@passtivus/core";
import { LookupError } from "./breaches.ts";
import { check } from "./check.ts";
import { ClipboardError } from "./clipboard.ts";
import { generate, type Plan } from "./generate.ts";
import { helpText } from "./help.ts";
import type { Host } from "./host.ts";
import { exportCommand, importCommand } from "./import.ts";
import { interactive } from "./interactive.ts";
import { LibraryError } from "./library/download.ts";
import { NoLinesError } from "./lines.ts";
import { page, poster, withCommand, wrap } from "./look.ts";
import {
  type Command,
  checkOptionsFor,
  type Options,
  onlyMainNames,
  parseOptions,
  withPlainNames,
} from "./options.ts";
import { CancelledError } from "./password.ts";
import { phrasePlan } from "./phrase.ts";
import { pools } from "./pools.ts";
import { rehearseCommand } from "./rehearse.ts";
import { loadSettings, type Settings, withSaved } from "./settings.ts";
import { suggest } from "./suggest.ts";
import { wordsPlan } from "./words.ts";

/** Exit codes (PLAN.md §6): 0 OK, 1 error, 2 refused as too weak. */
export const EXIT = { ok: 0, error: 1, refused: 2 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** What can be typed, and the command it runs. The show's names come first. */
export const COMMANDS: ReadonlyMap<string, Command> = new Map([
  ["regift", "phrase"],
  ["phrase", "phrase"],
  ["big-salad", "words"],
  ["words", "words"],
  ["gen", "words"],
  ["library-card", "fetch-lines"],
  ["fetch-lines", "fetch-lines"],
  ["airing", "check"],
  ["check", "check"],
  ["understudy", "rehearse"],
  ["rehearse", "rehearse"],
  ["bookman", "pools"],
  ["pools", "pools"],
  ["vandelay", "import"], // or export: see `commandFor`
  ["import", "import"],
  ["export", "export"],
  ["festivus", "festivus"],
]);

/** Vandelay Industries does both: it imports a file, and without one it exports. */
function commandFor(typed: string, file: string | undefined): Command | undefined {
  return typed === "vandelay" && file === undefined ? "export" : COMMANDS.get(typed);
}

/** These ask for a password, so whatever is typed after them is probably that. */
const ASKS: ReadonlySet<Command | undefined> = new Set<Command>(["check", "rehearse"]);

/** What can come after a command's name. The others take nothing. */
const ARGUMENT: Partial<Record<Command, string>> = { import: "file", "fetch-lines": "folder" };

/** Mistakes and missing pieces that a message can explain. Anything else is a bug. */
const EXPECTED = [SettingsError, ClipboardError, NoLinesError, LookupError, LibraryError];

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
    // Nothing got parsed, so this goes by what was typed.
    const typed = {
      "no-tinsel": argv.includes("--no-tinsel"),
      defaults: argv.includes("--defaults"),
    };
    const { host } = dress(typed, outside);
    const asking = argv.find((arg) => ASKS.has(COMMANDS.get(arg)));
    if (asking !== undefined) return passwordTyped(asking, host);
    // Node's advice after an unknown option is about arguments we don't take. Some of
    // its other messages end in a period already.
    const [message = ""] = (error as Error).message.split(/\. To specify a positional|\.$/);
    return fail(`${message}. Try --help.`, host);
  }

  const { saved, tinsel, host } = dress(options, outside);
  if (options.version) {
    host.stdout(`${host.version}\n`);
    return EXIT.ok;
  }
  if (options.help) {
    host.stdout(helpText(tinsel, host));
    return EXIT.ok;
  }

  const [typed = "phrase", extra, more] = positionals;
  const command = commandFor(typed, extra);
  if (command === undefined) return unknownCommand(typed, tinsel, host);
  // They take no option with a value, so "-secret" isn't one, though it reads as --sep.
  const hasValue = Object.values(options).some((value) => typeof value === "string");
  if (ASKS.has(command) && (extra !== undefined || hasValue)) return passwordTyped(typed, host);
  const argument = ARGUMENT[command];
  if (argument !== undefined && more !== undefined) {
    return fail(`"${typed}" takes one ${argument} at a time. Try --help.`, host);
  }
  if (argument === undefined && extra !== undefined) {
    return fail(`"${typed}" doesn't take arguments, but got "${extra}". Try --help.`, host);
  }
  /** Saved options that are part of what went wrong. */
  let blamed: readonly string[] = [];
  try {
    checkOptionsFor(command, options, typed);
    options = withPlainNames(options);
    if (command === "import") {
      if (extra === undefined) throw new SettingsError("import what? Name a file after it");
      importCommand(extra, tinsel, host);
      return EXIT.ok;
    }
    if (command === "fetch-lines") {
      // Loaded only here, because it's needed once.
      const { libraryCard } = await import("./library-card.ts");
      await libraryCard(extra, tinsel, host);
      return EXIT.ok;
    }
    if (saved instanceof Error) {
      throw new SettingsError(`${saved.message}, or add --defaults to leave them out`);
    }
    const own = saved["word-list"];
    switch (command) {
      case "phrase":
      case "words": {
        const planFor = (options: Options) =>
          command === "phrase"
            ? phrasePlan(options, { regifted: typed === "regift", tinsel }, host)
            : wordsPlan(options, own);
        const { options: all, used } = withSaved(options, saved[command]);
        let plan: Plan;
        try {
          plan = planFor(all);
        } catch (error) {
          // Not their fault if it goes just as wrong without them.
          if ((error as Error).message !== problemWith(() => planFor(options))) {
            blamed = Object.keys(onlyMainNames(used));
          }
          throw error;
        }
        const make = all.interactive ? interactive : generate;
        await make(plan, all, tinsel, host);
        break;
      }
      case "check":
        await check(options, own, tinsel, host);
        break;
      case "rehearse":
        await rehearseCommand(tinsel, host);
        break;
      case "pools":
        pools(options, own, tinsel, host);
        break;
      case "export":
        exportCommand(saved, tinsel, host);
        break;
      case "festivus":
        // Asked for by name, so it shows even with --no-tinsel. The pole has none anyway.
        host.stdout(
          page(
            hatch({ type: "festivus" }, { tinsel: true }).map((pole) => poster(pole, host)),
            host,
          ),
        );
        break;
    }
    return EXIT.ok;
  } catch (error) {
    if (error instanceof RefusedError) {
      const code = refuse(error, command, tinsel, host);
      blameSettings(blamed, host);
      return code;
    }
    if (error instanceof CancelledError) {
      return fail(["cancelled", ...hatch({ type: "cancelled" }, { tinsel })].join(". "), host);
    }
    if (!EXPECTED.some((type) => error instanceof type)) throw error;
    const code = fail((error as Error).message, host);
    blameSettings(blamed, host);
    return code;
  }
}

/** Tinsel is for people: piped output never has any (PLAN.md §10). Without it, nothing has color. */
function dress(options: Options, outside: Host) {
  const saved = savedSettings(options, outside);
  const plain = options["no-tinsel"] || (!(saved instanceof Error) && saved["no-tinsel"]);
  const tinsel = outside.interactive && !plain;
  return { saved, tinsel, host: tinsel ? outside : undecorated(outside) };
}

function undecorated(outside: Host): Host {
  return {
    ...outside,
    // Not copied, because the size can change.
    get columns() {
      return outside.columns;
    },
    get rows() {
      return outside.rows;
    },
    style: (_style, text) => text,
    redraw: undefined,
  };
}

/** Broken settings shouldn't get in the way of --help, or of importing better ones. */
function savedSettings({ defaults }: Options, host: Host): Settings | SettingsError {
  try {
    const { "word-list": list, ...others } = loadSettings(host);
    // Even with --defaults the list is there, for whoever asks for it with --imported.
    return { ...(defaults ? {} : others), ...(list ? { "word-list": list } : {}) };
  } catch (error) {
    if (error instanceof SettingsError) return defaults ? {} : error;
    throw error;
  }
}

/** What's wrong with a plan, or undefined if nothing is. */
function problemWith(plan: () => unknown): string | undefined {
  try {
    plan();
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

/** Without this, a complaint about an option that nobody typed would make no sense. */
function blameSettings(blamed: readonly string[], host: Host): void {
  if (blamed.length === 0) return;
  const names = blamed.map((name) => `--${name}`).join(", ");
  host.stderr(`Your saved settings count too (${names}). To leave them out, add --defaults.\n`);
}

function fail(message: string, host: Host): ExitCode {
  host.stderr(`${complaint(message, host)}\n`);
  return EXIT.error;
}

function complaint(message: string, host: Host): string {
  const [first = "", ...others] = message.split("\n").map((line) => withCommand(line, host));
  const lines = [`${host.style(["bold", "red"], "passtivus:")} ${first}`, ...others];
  return lines.flatMap((line) => (host.interactive ? wrap(line, host.columns) : [line])).join("\n");
}

/** What follows `airing` or `understudy` is probably the password, so this never repeats any of it. */
function passwordTyped(command: string, host: Host): ExitCode {
  return fail(
    `"${command}" asks for the password itself. One typed as part of a command is saved in ` +
      "your shell's history, so clear it from there. For options, try --help.",
    host,
  );
}

function refuse(error: RefusedError, command: Command, tinsel: boolean, host: Host): ExitCode {
  const joke = hatch({ type: "refused" }, { tinsel }).map((line) =>
    host.style(["bold", "red"], line),
  );
  const instead = INSTEAD[error.reason] ?? STRONGER[command];
  if (joke.length > 0) host.stderr(page([joke], host));
  host.stderr(
    `${complaint(`${error.message}. Use ${instead}, or --force to get it anyway.`, host)}\n`,
  );
  if (joke.length > 0) host.stderr("\n");
  return EXIT.refused;
}

function unknownCommand(command: string, tinsel: boolean, host: Host): ExitCode {
  const close = suggest(command, [...COMMANDS.keys()]);
  if (close === undefined) return fail(`unknown command "${command}". Try --help.`, host);
  const joke = hatch({ type: "mistyped" }, { tinsel }).map((line) => ` ${line}`);
  return fail(`unknown command "${command}". Did you mean "${close}"?${joke.join("")}`, host);
}
