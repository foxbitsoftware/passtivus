import { EventEmitter } from "node:events";
import { Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { exitOnBrokenPipe, exitOnceWritten } from "./pipe.ts";

const failure = (code: string) => Object.assign(new Error(code), { code });

describe("exitOnBrokenPipe", () => {
  it("exits quietly when the reader goes away", () => {
    const stream = new EventEmitter();
    const exit = vi.fn();
    exitOnBrokenPipe(stream, exit);
    stream.emit("error", failure("EPIPE"));
    expect(exit).toHaveBeenCalledOnce();
  });

  it("rethrows any other stream error", () => {
    const stream = new EventEmitter();
    const exit = vi.fn();
    exitOnBrokenPipe(stream, exit);
    expect(() => stream.emit("error", failure("EIO"))).toThrow("EIO");
    expect(exit).not.toHaveBeenCalled();
  });
});

describe("exitOnceWritten", () => {
  /** A stream whose reader takes its time. */
  const slow = (seen: string[]) =>
    new Writable({
      write(chunk, _, done) {
        setTimeout(() => {
          seen.push(String(chunk));
          done();
        }, 10);
      },
    });

  it("waits until everything is out, on every stream", async () => {
    const seen: string[] = [];
    const [out, err] = [slow(seen), slow(seen)];
    for (const word of ["these", "pretzels", "are"]) out.write(word);
    err.write("thirsty");
    await exitOnceWritten([out, err], () => seen.push("exit"));
    expect(seen.filter((text) => text !== "").sort()).toEqual(
      ["are", "exit", "pretzels", "these", "thirsty"].sort(),
    );
    expect(seen.at(-1)).toBe("exit");
  });

  it("doesn't wait for a reader that's gone", async () => {
    const gone = slow([]);
    gone.on("error", () => {});
    gone.destroy();
    const exit = vi.fn();
    await exitOnceWritten([gone], exit);
    expect(exit).toHaveBeenCalledOnce();
  });
});
