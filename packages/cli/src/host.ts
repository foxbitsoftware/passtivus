import type { RandomSource } from "@passtivus/core";
import type { Downloading } from "./library/download.ts";
import type { SourceFile } from "./library/source.ts";
import type { SettingsFile } from "./settings.ts";
import type { Shelf } from "./shelf.ts";

/** The few text styles the CLI uses, named as in `util.styleText`. */
export type Style = "bold" | "dim" | "inverse" | "red" | "yellow" | "green" | "cyan" | "magenta";

/** Everything the CLI needs from outside, so tests can run it without a process. */
export interface Host {
  readonly version: string;
  /**
   * Whether a person is reading stdout. If not (piped output), the CLI prints the
   * passphrases and nothing else, except warnings, errors and what was asked for.
   */
  readonly interactive: boolean;
  /** The size of the terminal right now: it can change while a command runs. */
  readonly columns: number;
  readonly rows: number;
  readonly now: Date;
  /** Whether someone can type: stdin is a terminal, not a pipe. */
  readonly keyboard: boolean;
  /** Always `globalThis.crypto` outside tests. Never build an option that sets it. */
  readonly random: RandomSource;
  /** Passphrases, and output that was asked for, such as --help. */
  stdout(text: string): void;
  /** Everything else: strength, credits, banners, jokes, warnings and errors. */
  stderr(text: string): void;
  /** Styles text for the terminal, or returns it as is where color is off. */
  style(style: Style | readonly Style[], text: string): string;
  /**
   * Writes a short line on stderr over the one it wrote before, for a countdown. Undefined
   * where that would leave a trail of them.
   */
  readonly redraw: ((line: string) => void) | undefined;
  /**
   * Puts text on the clipboard, or throws a `ClipboardError`. Returns after how many seconds
   * it will be cleared, or undefined if it stays.
   */
  copy(text: string): Promise<number | undefined>;
  /** Where the lines from the show are, once `library-card` has got them. */
  readonly shelf: Shelf;
  /**
   * Goes online, so only for library-card. Downloads a transcript, or throws a `LibraryError`.
   * Whoever calls it has to check that it's the right one.
   */
  download(file: SourceFile, how: Downloading): Promise<string>;
  /** Where the settings from `import` are kept. */
  readonly settingsFile: SettingsFile;
  /** Reads a file that the person named. Throws a `SettingsError` if it can't. */
  readFile(path: string): string;
  /**
   * Asks for a password without showing it, or reads it from a pipe. Returns whatever comes:
   * `onePassword` checks it. Throws a `CancelledError` if the person backs out.
   */
  readPassword(prompt: string): Promise<string>;
  /**
   * Goes online, so only for --out-there. Returns the list of leaked hashes that start with these
   * 5 characters, or throws a `LookupError`. Aborting `signal` gives up on it.
   */
  leakedHashes(start: string, signal?: AbortSignal): Promise<string>;
  /** Waits for a single key, without showing it. Throws a `CancelledError` on Ctrl+C. */
  readKey(): Promise<string>;
  /**
   * Waits, unless the person presses Enter. What they type meanwhile isn't shown. Calls `tick`
   * every second, with how many are left.
   */
  pause(ms: number, tick?: (left: number) => void): Promise<void>;
  /**
   * Does something that takes a while. Keys pressed meanwhile do nothing, and don't show. Ctrl+C
   * aborts the signal, and then this throws a `CancelledError`. Only for when `keyboard` is true.
   */
  undisturbed<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T>;
  /** Runs something on a screen of its own, which leaves nothing behind. */
  fullScreen<T>(body: () => Promise<T>): Promise<T>;
}
