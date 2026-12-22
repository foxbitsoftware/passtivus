import { parseArgs } from "node:util";
import { SUBTITLE, TAGLINE } from "@passtivus/core";

/** Exit codes (PLAN.md §6): 0 OK, 1 usage error, 2 refused. */
export const EXIT = { ok: 0, usage: 1, refused: 2 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/**
 * Where output goes. Generated passphrases go to stdout; strength, credits,
 * banners and jokes go to stderr. --help and --version print to stdout, as
 * CLIs usually do, so `passtivus --help | less` works.
 */
export interface Io {
  stdout(text: string): void;
  stderr(text: string): void;
}

const HELP = `passtivus: ${TAGLINE}
${SUBTITLE}

The generator is built, but this command can't run it yet.

Usage: passtivus [options]

Options
  -h, --help       show this help
  -v, --version    show the version
`;

export function run(argv: readonly string[], io: Io, version: string): ExitCode {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (error) {
    io.stderr(`passtivus: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT.usage;
  }

  const { values, positionals } = parsed;
  if (values.version) {
    io.stdout(`${version}\n`);
    return EXIT.ok;
  }
  if (values.help || positionals.length === 0) {
    io.stdout(HELP);
    return EXIT.ok;
  }
  io.stderr(`passtivus: unknown command "${positionals[0]}". Try --help.\n`);
  return EXIT.usage;
}

function parse(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
}
