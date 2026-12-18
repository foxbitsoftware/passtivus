import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { exitOnBrokenPipe } from "./pipe.ts";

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
