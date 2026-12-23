/**
 * Downloads the transcripts, for library-card. Besides breaches.ts, this is the only code that goes
 * online (PLAN.md §5, "Going online"). The request says nothing about whoever makes it.
 */
import type { Source, SourceFile } from "./source.ts";

/** How long to wait for the next piece. A slow connection can take longer for all of it. */
const PATIENCE = 20_000;

/** The lines couldn't be had. The message can have more than one line. */
export class LibraryError extends Error {
  override readonly name = "LibraryError";
}

export interface Downloading {
  /** Called with the size of each piece as it comes in. */
  readonly tell?: ((bytes: number) => void) | undefined;
  /** Aborted when nobody needs the file anymore. */
  readonly signal?: AbortSignal | undefined;
  readonly patience?: number;
}

/** Whoever calls this has to check that it's the right file. */
export async function download(
  file: SourceFile,
  { baseUrl, page, scripts, episodes }: Source,
  { tell, signal, patience = PATIENCE }: Downloading = {},
): Promise<string> {
  const url = new URL(file.name, baseUrl);
  const problem = (reason: string) =>
    new LibraryError(
      `Couldn't download the transcripts: ${url.hostname} ${reason}.\n` +
        `You can also get ${scripts.name} and ${episodes.name} from ${page}\n` +
        "Then name their folder: passtivus library-card <folder>",
    );
  const stop = new AbortController();
  const cancel = () => stop.abort();
  const late = setTimeout(() => stop.abort(problem("stopped answering")), patience);
  signal?.addEventListener("abort", cancel);
  try {
    const response = await fetch(url, { redirect: "error", signal: stop.signal });
    if (response.status !== 200) throw problem(`answered with an error (${response.status})`);
    const pieces: Uint8Array[] = [];
    let size = 0;
    for await (const piece of response.body ?? []) {
      late.refresh();
      pieces.push(piece);
      size += piece.length;
      if (size > file.bytes) throw problem("sent something else");
      tell?.(piece.length);
    }
    return Buffer.concat(pieces).toString("utf8");
  } catch (error) {
    if (error instanceof LibraryError) throw error;
    const { code } = ((error as Error).cause ?? {}) as NodeJS.ErrnoException;
    throw problem(`couldn't be reached${code === undefined ? "" : ` (${code})`}`);
  } finally {
    clearTimeout(late);
    signal?.removeEventListener("abort", cancel);
    stop.abort(); // or an answer that nobody reads would keep the command from ending
  }
}
