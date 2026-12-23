/**
 * Downloads the transcripts, for library-card. Besides breaches.ts, this is the only code that goes
 * online (PLAN.md §5, "Going online"). The request says nothing about whoever makes it.
 */
import { get as getPlain, type IncomingMessage } from "node:http";
import { get as getSecure } from "node:https";
import { pipeline, type Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import type { Source, SourceFile } from "./source.ts";

/**
 * How long to wait for the next piece. A slow connection can take longer for all of it. The first
 * try waits half as long, because a new connection often works at once.
 */
const PATIENCE = 20_000;

/** The lines couldn't be had. The message can have more than one line. */
export class LibraryError extends Error {
  override readonly name = "LibraryError";
}

export interface Downloading {
  /** Called with the size of each piece as it comes in, and with less than 0 to start over. */
  readonly tell?: ((bytes: number) => void) | undefined;
  /** Aborted when nobody needs the file anymore. */
  readonly signal?: AbortSignal | undefined;
  readonly patience?: number;
}

/** Why one try failed. */
class Trouble extends Error {
  /** Another try could work. */
  readonly passing: boolean;

  constructor(reason: string, passing: boolean) {
    super(reason);
    this.passing = passing;
  }
}

/** What a server answered, however it was asked. */
interface Answer {
  readonly status: number;
  readonly body: AsyncIterable<Uint8Array> | Iterable<Uint8Array>;
}

type Ask = (url: URL, signal: AbortSignal) => Promise<Answer>;

/** Tries twice, if that could help. Whoever calls this has to check that it's the right file. */
export async function download(
  file: SourceFile,
  { baseUrl, page, scripts, episodes }: Source,
  { tell, signal, patience = PATIENCE }: Downloading = {},
): Promise<string> {
  const url = new URL(file.name, baseUrl);
  const attempt = (ask: Ask, wait: number) =>
    tryOnce(ask, url, file.bytes, { tell, signal, patience: wait });
  const again = (trouble: Trouble) => {
    if (!trouble.passing || signal?.aborted) throw trouble;
    return attempt(askAnew, patience);
  };
  try {
    return await attempt(askFirst, patience / 2).catch(again);
  } catch (error) {
    const { message, passing } = error as Trouble;
    const files = `${scripts.name} and ${episodes.name} from ${page}`;
    throw new LibraryError(
      `Couldn't download the transcripts: ${url.hostname} ${message}.\n` +
        (passing
          ? `Try again in a moment: passtivus library-card\nIf that doesn't help, get ${files}\n`
          : `You can also get ${files}\n`) +
        "Then name their folder: passtivus library-card <folder>",
    );
  }
}

async function tryOnce(
  ask: Ask,
  url: URL,
  most: number,
  { tell, signal, patience }: Downloading & { readonly patience: number },
): Promise<string> {
  const stop = new AbortController();
  const cancel = () => stop.abort();
  const late = setTimeout(() => stop.abort(new Trouble("stopped answering", true)), patience);
  signal?.addEventListener("abort", cancel);
  let size = 0;
  try {
    const { status, body } = await ask(url, stop.signal);
    if (status !== 200) {
      throw new Trouble(`answered with an error (${status})`, status === 429 || status >= 500);
    }
    const pieces: Uint8Array[] = [];
    for await (const piece of body) {
      late.refresh();
      if (size + piece.length > most) throw new Trouble("sent something else", false);
      pieces.push(piece);
      size += piece.length;
      tell?.(piece.length);
    }
    return Buffer.concat(pieces).toString("utf8");
  } catch (error) {
    tell?.(-size);
    if (error instanceof Trouble) throw error;
    if (stop.signal.reason instanceof Trouble) throw stop.signal.reason;
    const { cause = error } = error as Error; // fetch wraps what went wrong
    const { code } = cause as NodeJS.ErrnoException;
    throw new Trouble(`couldn't be reached${code === undefined ? "" : ` (${code})`}`, true);
  } finally {
    clearTimeout(late);
    signal?.removeEventListener("abort", cancel);
    stop.abort(); // or an answer that nobody reads would keep the command from ending
  }
}

/** With `fetch`, because that follows NODE_USE_ENV_PROXY. `node:https` only does since Node 24.5. */
async function askFirst(url: URL, signal: AbortSignal): Promise<Answer> {
  const { status, body } = await fetch(url, { redirect: "manual", signal });
  return { status, body: body ?? [] };
}

/**
 * On a connection of its own. `fetch` can share one between requests (HTTP/2), and goes on using it
 * after a request on it has stalled. Closing each one keeps `node:https` from using it again.
 */
async function askAnew(url: URL, signal: AbortSignal): Promise<Answer> {
  const get = url.protocol === "http:" ? getPlain : getSecure; // only tests go without the "s"
  const headers = { "accept-encoding": "gzip", connection: "close" };
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { signal, headers }, resolve).on("error", reject);
  });
  return { status: response.statusCode ?? 0, body: unpacked(response) };
}

function unpacked(response: IncomingMessage): Readable {
  if (response.headers["content-encoding"] !== "gzip") return response;
  return pipeline(response, createGunzip(), () => {}); // whoever reads it gets the errors
}
