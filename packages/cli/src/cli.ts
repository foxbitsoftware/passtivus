import { hatch, RefusedError, SettingsError } from "@passtivus/core";
import { ClipboardError } from "./clipboard.ts";
import { helpText } from "./help.ts";
import type { Host } from "./host.ts";
import { type Options, parseOptions } from "./options.ts";
import { suggest } from "./suggest.ts";
import { words } from "./words.ts";

/** Exit codes (PLAN.md §6): 0 OK, 1 error, 2 refused as too weak. */
export const EXIT = { ok: 0, error: 1, refused: 2 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

const COMMANDS = ["words", "gen", "festivus"] as const;

/** Runs one command line and returns the exit code. */
export function run(argv: readonly string[], outside: Host): ExitCode {
  let options: Options;
  let positionals: string[];
  try {
    ({ values: options, positionals } = parseOptions(argv));
  } catch (error) {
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

  const [command = "words", extra] = positionals;
  if (extra !== undefined) {
    return fail(`"${command}" doesn't take arguments, but got "${extra}". Try --help.`, host);
  }
  try {
    switch (command) {
      case "words":
      case "gen":
        words(options, tinsel, host);
        return EXIT.ok;
      case "festivus":
        // Asked for by name, so it shows even with --no-tinsel. The pole has none anyway.
        host.stdout(`${hatch({ type: "festivus" }, { tinsel: true }).join("\n")}\n`);
        return EXIT.ok;
      default:
        return unknownCommand(command, tinsel, host);
    }
  } catch (error) {
    if (error instanceof RefusedError) return refuse(error, tinsel, host);
    if (error instanceof SettingsError || error instanceof ClipboardError) {
      return fail(error.message, host);
    }
    throw error;
  }
}

function fail(message: string, host: Host): ExitCode {
  host.stderr(`passtivus: ${message}\n`);
  return EXIT.error;
}

function refuse(error: RefusedError, tinsel: boolean, host: Host): ExitCode {
  for (const line of hatch({ type: "refused" }, { tinsel })) {
    host.stderr(`${host.style("red", line)}\n`);
  }
  host.stderr(
    `passtivus: ${error.message}. Use more words, digits or symbols, or --force to get it anyway.\n`,
  );
  return EXIT.refused;
}

function unknownCommand(command: string, tinsel: boolean, host: Host): ExitCode {
  const close = suggest(command, COMMANDS);
  if (close === undefined) return fail(`unknown command "${command}". Try --help.`, host);
  const joke = hatch({ type: "mistyped" }, { tinsel }).map((line) => ` ${line}`);
  return fail(`unknown command "${command}". Did you mean "${close}"?${joke.join("")}`, host);
}
