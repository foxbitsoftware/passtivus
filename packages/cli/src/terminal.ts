/** What only a real terminal can do: single keys, waiting quietly, and a screen of its own. */
import type { Host } from "./host.ts";
import { CancelledError } from "./password.ts";

type Keyboard = NodeJS.ReadableStream & {
  readonly isTTY?: boolean;
  setRawMode?(on: boolean): unknown;
};

export const ENTER = "\r";
const CTRL_C = "\x03";
const CTRL_D = "\x04";
const ESCAPE = "\x1b";
/** How long the rest of an arrow key can take to arrive. After that, it was Escape itself. */
const ESCAPE_GAP = 100;
/** What comes after the escape character: "[A" for an arrow, "OP" for F1, "q" for Alt+Q. */
const WHOLE_KEY = /^(?:\[[0-?]*[ -/]*[@-~]|O.|[^[O])/;

/** Waits for one key, without showing it. Ctrl+C and Ctrl+D throw a `CancelledError`. */
export async function readKey(input: Keyboard): Promise<string> {
  return quietly(input, async () => (await nextKey(input)) ?? CTRL_D);
}

/**
 * Waits this long, or until Enter. Other keys do nothing, and don't show up either. Calls
 * `tick` at every whole second, with how many are left.
 */
export async function pause(
  ms: number,
  input: Keyboard,
  tick?: (left: number) => void,
): Promise<void> {
  const end = performance.now() + ms;
  await quietly(input, async () => {
    for (let left = ms; left > 0; left = end - performance.now()) {
      tick?.(Math.ceil(left / 1000));
      if ((await nextKey(input, tick ? left % 1000 || 1000 : left)) === ENTER) return;
    }
  });
}

/** Does something while keys do nothing, apart from Ctrl+C and Ctrl+D: those call it off. */
export async function undisturbed<T>(
  input: Keyboard,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const stop = new AbortController();
  const onData = (chunk: string | Buffer) => {
    const keys = chunk.toString();
    if (keys.includes(CTRL_C) || keys.includes(CTRL_D)) stop.abort(new CancelledError());
  };
  return quietly(input, async () => {
    input.on("data", onData);
    try {
      return await work(stop.signal);
    } catch (error) {
      // Whatever it failed with after that, this is why.
      stop.signal.throwIfAborted();
      throw error;
    } finally {
      input.off("data", onData);
    }
  });
}

/** In raw mode, keys arrive one by one and the terminal doesn't print them. */
async function quietly<T>(input: Keyboard, body: () => Promise<T>): Promise<T> {
  input.setRawMode?.(true);
  input.resume();
  try {
    return await body();
  } finally {
    input.setRawMode?.(false);
    input.pause();
  }
}

/** The next key, or undefined if there's none within `ms`. */
function nextKey(input: Keyboard, ms?: number): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    /** A key that started with the escape character, as far as it has arrived. */
    let long = "";
    let rest: NodeJS.Timeout | undefined;
    const settle = (key: string | undefined) => {
      clearTimeout(timer);
      clearTimeout(rest);
      input.off("data", onData);
      input.off("end", onEnd);
      if (key === CTRL_C || key === CTRL_D) reject(new CancelledError());
      else resolve(key);
    };
    const onData = (chunk: string | Buffer) => {
      const keys = chunk.toString();
      const cancels = keys === CTRL_C || keys === CTRL_D;
      // Of keys typed fast, the first will do.
      if (cancels || (long === "" && !keys.startsWith(ESCAPE))) return settle([...keys][0]);
      // Arrows and the like are several characters, and a slow connection can split them.
      long += keys;
      clearTimeout(rest);
      if (WHOLE_KEY.test(long.slice(1))) settle(long);
      else rest = setTimeout(() => settle(long), ESCAPE_GAP);
    };
    const onEnd = () => settle(CTRL_D);
    const timer = ms === undefined ? undefined : setTimeout(() => settle(undefined), ms);
    input.on("data", onData);
    input.on("end", onEnd);
  });
}

/** The terminal's second screen, which has no history to scroll back through. */
const OPEN = "\x1b[?1049h";
const CLOSE = "\x1b[?1049l";
/** Goes to the top, then clears everything below. */
export const CLEAR = "\x1b[H\x1b[J";

/** Goes back to the start of the line, and clears it. */
const REWRITE = "\r\x1b[K";

/** `Host.redraw` for real, or undefined if this isn't a terminal that can do it. */
export function redrawOn(
  output: NodeJS.WritableStream & { readonly isTTY?: boolean },
  term: string | undefined,
): Host["redraw"] {
  return output.isTTY && term !== "dumb" ? (line) => output.write(REWRITE + line) : undefined;
}

/**
 * Runs something on a screen of its own. When it's done, however it ends, everything that was
 * on it is gone, and what was there before is back.
 */
export async function fullScreen<T>(
  output: NodeJS.WritableStream,
  body: () => Promise<T>,
): Promise<T> {
  const close = () => output.write(CLOSE);
  const stop = () => process.exit(1); // which closes it on the way out
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const signal of signals) process.on(signal, stop);
  process.on("exit", close);
  output.write(OPEN);
  try {
    return await body();
  } finally {
    close();
    process.off("exit", close);
    for (const signal of signals) process.off(signal, stop);
  }
}
