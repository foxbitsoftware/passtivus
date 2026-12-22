import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { SettingsError } from "@passtivus/core";

/** The person pressed Ctrl+C or Ctrl+D instead of typing a password. */
export class CancelledError extends Error {
  override readonly name = "CancelledError";

  constructor() {
    super("cancelled");
  }
}

/**
 * Reads a password: typed where nobody can see it, or whatever is piped in. It never comes
 * from the command line, which ends up in the shell's history (PLAN.md §5, rule 5).
 */
export async function readPassword(
  prompt: string,
  input: NodeJS.ReadableStream & { readonly isTTY?: boolean },
  output: NodeJS.WritableStream,
): Promise<string> {
  const password = input.isTTY ? await ask(prompt, input, output) : await readAll(input);
  if (password === "") throw new SettingsError("there's no password to check");
  // Checking only the first of several would look as if it had checked them all.
  if (/[\r\n]/.test(password)) throw new SettingsError("only one password at a time, please");
  return password;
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
      editor.once("line", resolve);
      editor.once("close", () => reject(new CancelledError()));
    });
  } finally {
    editor.close();
    output.write("\n");
  }
}

async function readAll(input: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) chunks.push(Buffer.from(chunk));
  const text = new TextDecoder().decode(Buffer.concat(chunks));
  return text.replace(/\r?\n$/, ""); // what echo and most tools add
}
