import type { RandomSource } from "@passtivus/core";

/** The few text styles the CLI uses, named as in `util.styleText`. */
export type Style = "dim" | "red" | "yellow" | "green" | "cyan";

/** Everything the CLI needs from outside, so tests can run it without a process. */
export interface Host {
  readonly version: string;
  /**
   * Whether a person is reading stdout. If not (piped output), the CLI prints the
   * passphrases and nothing else, except warnings, errors and what was asked for.
   */
  readonly interactive: boolean;
  readonly now: Date;
  /** Always `globalThis.crypto` outside tests. Never build an option that sets it. */
  readonly random: RandomSource;
  /** Passphrases, and output that was asked for, such as --help. */
  stdout(text: string): void;
  /** Everything else: strength, credits, banners, jokes, warnings and errors. */
  stderr(text: string): void;
  /** Styles text for the terminal, or returns it as is where color is off. */
  style(style: Style, text: string): string;
  /**
   * Puts text on the clipboard, or throws a `ClipboardError`. Returns after how many seconds
   * it will be cleared, or undefined if it stays.
   */
  copy(text: string): Promise<number | undefined>;
  /**
   * Reads a generated line file that ships with core: "2" to "12", "famous" or "credits".
   * Throws a `NoLinesError` if this copy of Passtivus was built without them.
   */
  lineFile(name: string): unknown;
  /**
   * Asks for a password without showing it, or reads it from a pipe. Throws a
   * `CancelledError` if the person backs out.
   */
  readPassword(prompt: string): Promise<string>;
}
