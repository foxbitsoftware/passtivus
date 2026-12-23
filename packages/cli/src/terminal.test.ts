import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CancelledError } from "./password.ts";
import { fullScreen, pause, readKey, redrawOn, undisturbed } from "./terminal.ts";

/** A keyboard that notes when raw mode goes on and off. */
function keyboard() {
  const raw: boolean[] = [];
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode: (on: boolean) => raw.push(on),
  });
  return { input, raw };
}

describe("readKey", () => {
  it.each([
    ["a letter", "q", "q"],
    ["Enter", "\r", "\r"],
    ["an arrow, whole", "\x1b[A", "\x1b[A"],
    ["Escape", "\x1b", "\x1b"],
    ["an accented letter", "é", "é"],
    ["only the first of several", "cq", "c"],
  ])("returns %s", async (_, sent, key) => {
    const { input, raw } = keyboard();
    input.write(sent);
    expect(await readKey(input)).toBe(key);
    expect(raw).toEqual([true, false]);
  });

  it.each([
    ["an arrow", ["\x1b", "[A"], "\x1b[A"],
    ["an arrow in three parts", ["\x1b", "[", "A"], "\x1b[A"],
    ["Page Up", ["\x1b[5", "~"], "\x1b[5~"],
    ["F1", ["\x1bO", "P"], "\x1bOP"],
  ])("puts %s back together when it arrives in pieces", async (_, pieces, key) => {
    const { input } = keyboard();
    const pressed = readKey(input);
    for (const piece of pieces) {
      input.write(piece);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(await pressed).toBe(key);
  });

  it("still cancels right after Escape", async () => {
    const { input } = keyboard();
    const pressed = readKey(input);
    input.write("\x1b");
    setImmediate(() => input.write("\x03"));
    await expect(pressed).rejects.toThrow(CancelledError);
  });

  it.each([
    ["Ctrl+C", "\x03"],
    ["Ctrl+D", "\x04"],
  ])("throws on %s, and leaves the terminal as it was", async (_, sent) => {
    const { input, raw } = keyboard();
    input.write(sent);
    await expect(readKey(input)).rejects.toThrow(CancelledError);
    expect(raw).toEqual([true, false]);
  });

  it("doesn't wait forever once the input has ended", async () => {
    const { input } = keyboard();
    input.end();
    await expect(readKey(input)).rejects.toThrow(CancelledError);
  });
});

describe("pause", () => {
  it("ends by itself, whatever else is typed", async () => {
    const { input, raw } = keyboard();
    input.write("x");
    const start = performance.now();
    await pause(60, input);
    expect(performance.now() - start).toBeGreaterThanOrEqual(55);
    expect(raw).toEqual([true, false]);
  });

  it("ends early with Enter", async () => {
    const { input } = keyboard();
    const start = performance.now();
    const paused = pause(60_000, input);
    input.write("x");
    setImmediate(() => input.write("\r"));
    await paused;
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it("counts the seconds that are left", async () => {
    const { input } = keyboard();
    const ticks: number[] = [];
    await pause(1100, input, (left) => ticks.push(left));
    // Timers can be a little early, and then the same second comes twice.
    expect([...new Set(ticks)]).toEqual([2, 1]);
    const { input: other } = keyboard();
    const paused = pause(60_000, other, (left) => ticks.push(left));
    other.write("\r");
    await paused;
    expect(ticks.at(-1)).toBe(60);
  });

  it("can be cancelled", async () => {
    const { input } = keyboard();
    input.write("\x03");
    await expect(pause(60_000, input)).rejects.toThrow(CancelledError);
  });
});

describe("undisturbed", () => {
  it("ignores keys until it's done", async () => {
    const { input, raw } = keyboard();
    const done = undisturbed(input, async (signal) => {
      expect(raw).toEqual([true]);
      for (const key of ["q", " ", "\r", "\x1b[A"]) input.write(key);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(signal.aborted).toBe(false);
      return 5;
    });
    expect(await done).toBe(5);
    expect(raw).toEqual([true, false]);
    // None of them are left for whatever comes next.
    const next = readKey(input);
    input.write("c");
    expect(await next).toBe("c");
  });

  it.each([
    ["Ctrl+C", "\x03"],
    ["Ctrl+D", "\x04"],
    ["Ctrl+C after other keys", "ab\x03"],
  ])("is called off by %s", async (_, sent) => {
    const { input, raw } = keyboard();
    const work = (signal: AbortSignal) =>
      new Promise<void>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
        input.write(sent);
      });
    await expect(undisturbed(input, work)).rejects.toThrow(CancelledError);
    expect(raw).toEqual([true, false]);
    expect(input.listenerCount("data")).toBe(0);
  });

  it("passes on what went wrong, and leaves the terminal as it was", async () => {
    const { input, raw } = keyboard();
    await expect(undisturbed(input, () => Promise.reject(new Error("soup")))).rejects.toThrow(
      "soup",
    );
    expect(raw).toEqual([true, false]);
  });
});

describe("redrawOn", () => {
  it("writes over the same line, only in a terminal that can", () => {
    const output = Object.assign(new PassThrough({ encoding: "utf8" }), { isTTY: true });
    const redraw = redrawOn(output, "xterm-256color");
    redraw?.("two");
    redraw?.("one");
    expect(output.read()).toBe("\r\x1b[Ktwo\r\x1b[Kone");
    expect(redrawOn(output, "dumb")).toBeUndefined();
    expect(redrawOn(new PassThrough(), "xterm-256color")).toBeUndefined();
  });
});

describe("fullScreen", () => {
  const OPEN = "\x1b[?1049h";
  const CLOSE = "\x1b[?1049l";
  const SIGNALS = ["exit", "SIGINT", "SIGTERM", "SIGHUP"] as const;
  const listeners = () => SIGNALS.map((event) => process.listeners(event as "exit").length);
  function screen() {
    const output = new PassThrough({ encoding: "utf8" });
    return { output, shown: () => output.read() as string };
  }
  afterEach(() => vi.restoreAllMocks());

  it("puts everything on a screen of its own, and closes it", async () => {
    const before = listeners();
    const { output, shown } = screen();
    expect(await fullScreen(output, async () => output.write("newman") && 5)).toBe(5);
    expect(shown()).toBe(`${OPEN}newman${CLOSE}`);
    expect(listeners()).toEqual(before);
  });

  it("closes it after an error too", async () => {
    const before = listeners();
    const { output, shown } = screen();
    await expect(fullScreen(output, () => Promise.reject(new CancelledError()))).rejects.toThrow(
      CancelledError,
    );
    expect(shown()).toBe(OPEN + CLOSE);
    expect(listeners()).toEqual(before);
  });

  it("exits on a signal, which closes it on the way out", async () => {
    const exit = vi.spyOn(process, "exit").mockReturnValue(undefined as never);
    const { output, shown } = screen();
    await fullScreen(output, async () => {
      for (const stop of process.listeners("SIGTERM").slice(-1)) stop("SIGTERM");
      expect(exit).toHaveBeenCalledWith(1);
      const close = process.listeners("exit").at(-1);
      close?.call(process, 1);
      expect(shown()).toBe(OPEN + CLOSE);
    });
  });
});
