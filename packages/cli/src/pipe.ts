import type { EventEmitter } from "node:events";

/**
 * Stops quietly when whoever reads the output goes away (`passtivus | head -1`).
 * With no listener, the stream's EPIPE error would crash with a stack trace.
 */
export function exitOnBrokenPipe(stream: EventEmitter, exit: () => void): void {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
    exit();
  });
}

/**
 * Ends the command once all of its output is out. Left to end by itself, it might never: on Node 24,
 * `fetch` goes on asking a proxy that hangs up, even after nobody needs the answer anymore.
 */
export async function exitOnceWritten(
  streams: readonly NodeJS.WritableStream[],
  exit: () => void,
): Promise<void> {
  const written = (stream: NodeJS.WritableStream) =>
    new Promise<void>((resolve) => {
      stream.write("", () => resolve()); // called after everything before it
    });
  await Promise.all(streams.map(written));
  exit();
}
