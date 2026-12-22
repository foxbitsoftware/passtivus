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
