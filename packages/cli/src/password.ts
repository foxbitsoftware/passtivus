import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { SettingsError } from "@passtivus/core";
import type { Host } from "./host.ts";
import { MARGIN } from "./look.ts";

/** The person pressed Ctrl+C or Ctrl+D instead of typing a password. */
export class CancelledError extends Error {
  override readonly name = "CancelledError";

  constructor() {
    super("cancelled");
  }
}

/**
 * How long to wait for more after a line, in ms. A long paste arrives in pieces, but they
 * follow each other closer than anyone can type.
 */
const PASTE_GAP = 50;

/**
 * Reads a password: typed where nobody can see it, or whatever is piped in. It never comes
 * from the command line, which ends up in the shell's history (PLAN.md §5, rule 5).
 */
export async function readPassword(
  prompt: string,
  input: NodeJS.ReadableStream & { readonly isTTY?: boolean },
  output: NodeJS.WritableStream,
): Promise<string> {
  return input.isTTY ? ask(prompt, input, output) : readAll(input);
}

/** Asks for something secret. If it comes from a pipe instead, nobody sees the question. */
export function askFor(what: string, host: Host): Promise<string> {
  const asks = host.interactive && host.keyboard;
  if (asks) host.stderr("\n");
  return host.readPassword(`${asks ? MARGIN : ""}${what} (it stays hidden): `);
}

/** Makes sure that it is one password: not nothing, and not a whole list of them. */
export function onePassword(text: string): string {
  if (text === "") throw new SettingsError("there's no password there");
  // Taking only the first of several would look as if it had taken them all.
  if (/[\r\n]/.test(text)) throw new SettingsError("only one password at a time, please");
  return text;
}

async function ask(
  prompt: string,
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
): Promise<string> {
  // Node's own line editor handles backspace, pasting and accents. It echoes what is
  // typed to its output, so it gets one that goes nowhere.
  const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
  const editor = createInterface({ input, output: nowhere, terminal: true, historySize: 0 });
  output.write(prompt);
  try {
    return await new Promise<string>((resolve, reject) => {
      const lines: string[] = [];
      // Everything that was pasted, so that `onePassword` can refuse more than one line.
      const done = () => resolve([...lines, ...(editor.line ? [editor.line] : [])].join("\n"));
      let waiting: NodeJS.Timeout | undefined;
      editor.on("line", (line) => {
        lines.push(line);
        clearTimeout(waiting);
        waiting = setTimeout(done, PASTE_GAP);
      });
      editor.once("close", () => reject(new CancelledError()));
      // After Ctrl+Z and `fg`, Node leaves it to us to go on reading.
      editor.on("SIGCONT", () => {
        output.write(prompt);
        editor.resume();
      });
    });
  } finally {
    editor.close();
    output.write("\n");
  }
}

/** Anything but UTF-8 is refused: guessing at it would be judging some other password. */
function decode(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SettingsError("that password isn't in UTF-8, so not all of it can be read");
  }
}

async function readAll(input: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) chunks.push(Buffer.from(chunk));
  return decode(Buffer.concat(chunks)).replace(/\r?\n$/, ""); // what echo and most tools add
}
