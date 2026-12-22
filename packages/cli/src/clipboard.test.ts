import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ClipboardError,
  type ClipboardTool,
  clearIfUnchanged,
  clipboardTools,
  copyForAWhile,
  copyToClipboard,
} from "./clipboard.ts";

// These never touch the real clipboard: small Node scripts and a file stand in for it.
let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "passtivus-"));
  file = join(folder, "clipboard");
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

const node = (code: string) => ({ command: process.execPath, args: ["-e", code] });
const SAVE = `fs.writeFileSync(process.env.FAKE_CLIPBOARD, fs.readFileSync(0))`;
const PRINT = `process.stdout.write(fs.readFileSync(process.env.FAKE_CLIPBOARD))`;
const script = (copy: string, paste = PRINT): ClipboardTool => ({
  copy: node(copy),
  paste: node(paste),
  clear: node(SAVE),
  env: { FAKE_CLIPBOARD: file },
});
const onClipboard = () => readFileSync(file, "utf8");

describe("copyToClipboard", () => {
  it("hands the text to the tool through stdin, unchanged", () => {
    copyToClipboard("no·soup\nfor-you", [script(SAVE)]);
    expect(onClipboard()).toBe("no·soup\nfor-you");
  });

  it("moves on when a tool is missing or fails", () => {
    const nothing = { command: "passtivus-no-such-tool", args: [] };
    const missing = { copy: nothing, paste: nothing, clear: nothing };
    copyToClipboard("newman", [missing, script("process.exit(1)"), script(SAVE)]);
    expect(onClipboard()).toBe("newman");
  });

  it("says so when nothing works, without repeating the text", () => {
    const copy = () => copyToClipboard("newman", [script("process.exit(1)")]);
    expect(copy).toThrow(ClipboardError);
    expect(copy).not.toThrow("newman");
  });

  it("stops at a tool that gets stuck, and says it may have copied", () => {
    const stuck = script(`${SAVE}; setTimeout(() => {}, 20_000)`);
    const other = script(`fs.writeFileSync(process.env.FAKE_CLIPBOARD, "second tool ran")`);
    expect(() => copyToClipboard("newman", [stuck, other], 1000)).toThrow("may or may not be");
    expect(onClipboard()).toBe("newman");
  });

  it("doesn't wait for a tool that keeps running in the background", () => {
    // xclip and wl-copy do this: the parent exits, a child stays to serve the clipboard.
    const linger = `require("node:child_process").spawn(process.execPath,
      ["-e", "setTimeout(() => {}, 4000)"], { detached: true, stdio: "inherit" }).unref()`;
    const start = performance.now();
    copyToClipboard("newman", [script(linger)]);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe("clearIfUnchanged", () => {
  it("clears what it copied, and leaves anything newer alone", () => {
    const tool = copyToClipboard("no·soup\nfor-you", [script(SAVE)]);
    expect(clearIfUnchanged("no·soup\nfor-you", tool)).toBe(true);
    expect(onClipboard()).toBe("");
    copyToClipboard("a phone number", [tool]);
    expect(clearIfUnchanged("no·soup\nfor-you", tool)).toBe(false);
    expect(onClipboard()).toBe("a phone number");
  });

  it("leaves it alone when it can't tell", () => {
    const tool = copyToClipboard("newman", [script(SAVE, `${PRINT}; process.exitCode = 1`)]);
    expect(clearIfUnchanged("newman", tool)).toBe(false);
    expect(onClipboard()).toBe("newman");
  });
});

describe("copyForAWhile", () => {
  it("leaves a helper behind that clears it", async () => {
    expect(await copyForAWhile("newman", [script(SAVE)], 1)).toBe(1);
    expect(onClipboard()).toBe("newman");
    await vi.waitFor(() => expect(onClipboard()).toBe(""), { timeout: 10_000, interval: 50 });
  });

  it("doesn't promise anything if the helper dies at once", async () => {
    // Node refuses to start with this, but the stand-in for the clipboard tool doesn't get it.
    vi.stubEnv("NODE_OPTIONS", "--no-such-option");
    const tool = script(SAVE);
    const works = { ...tool, env: { ...tool.env, NODE_OPTIONS: "" } };
    expect(await copyForAWhile("newman", [works], 1)).toBeUndefined();
    expect(onClipboard()).toBe("newman");
  });

  it("starts over when the same text is copied again", async () => {
    await copyForAWhile("newman", [script(SAVE)], 2);
    await copyForAWhile("newman", [script(SAVE)], 4);
    await new Promise((resolve) => setTimeout(resolve, 2800));
    expect(onClipboard()).toBe("newman"); // the first helper would have cleared it by now
    await vi.waitFor(() => expect(onClipboard()).toBe(""), { timeout: 10_000, interval: 50 });
  });

  it("never clears what was copied since", async () => {
    // The tool notes when it's asked to paste, so there's no guessing when it's done.
    const looked = join(folder, "looked");
    const tool = script(SAVE, `${PRINT}; fs.writeFileSync(${JSON.stringify(looked)}, "")`);
    await copyForAWhile("newman", [tool], 1);
    copyToClipboard("a phone number", [tool]);
    await vi.waitFor(() => expect(existsSync(looked)).toBe(true), { timeout: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(onClipboard()).toBe("a phone number");
  });

  it("starts the helper with nothing but its own path, since anyone can see arguments", async () => {
    await copyForAWhile("newman", [script(SAVE)], 2);
    const { stdout } = spawnSync("ps", ["-axww", "-o", "args"], { encoding: "utf8" });
    const helper = `${process.execPath} ${join(import.meta.dirname, "clear-later.ts")}`;
    // Not a matcher on stdout: if that failed, it would print everything that's running.
    expect(stdout.split("\n").some((args) => args.trim() === helper)).toBe(true);
    await vi.waitFor(() => expect(onClipboard()).toBe(""), { timeout: 10_000 });
  });
});

describe("clipboardTools", () => {
  const commands = (platform: NodeJS.Platform, env = {}) =>
    clipboardTools(platform, env).map((tool) => tool.copy.command);

  it("knows each system's own tools", () => {
    expect(commands("darwin")).toEqual(["pbcopy"]);
    expect(commands("linux")).toEqual(["xclip", "xsel", "wl-copy"]);
    expect(commands("linux", { WAYLAND_DISPLAY: "wayland-0" })[0]).toBe("wl-copy");
  });

  it("copies, pastes and clears with tools that come together", () => {
    const tools = [
      ...clipboardTools("darwin", {}),
      ...clipboardTools("linux", {}),
      ...clipboardTools("win32", {}),
    ].map(({ copy, paste, clear }) => [copy, paste, clear].map(({ command }) => command));
    const powershell = expect.stringMatching(/powershell\.exe$/);
    expect(tools).toEqual([
      ["pbcopy", "pbpaste", "pbcopy"],
      ["xclip", "xclip", "xclip"],
      ["xsel", "xsel", "xsel"],
      ["wl-copy", "wl-paste", "wl-copy"],
      [powershell, powershell, powershell],
    ]);
  });

  it("starts PowerShell by its full path, never one from the current folder", () => {
    const path = "System32\\WindowsPowerShell\\v1.0\\powershell.exe";
    expect(commands("win32", { SystemRoot: "D:\\Win" })).toEqual([`D:\\Win\\${path}`]);
    expect(commands("win32")).toEqual([`C:\\Windows\\${path}`]);
  });

  it("keeps wl-copy's temporary file in the private runtime folder", () => {
    const env = { WAYLAND_DISPLAY: "wayland-0", XDG_RUNTIME_DIR: "/run/user/1000" };
    expect(clipboardTools("linux", env)[0]?.env).toEqual({ TMPDIR: "/run/user/1000" });
  });

  it("gives pbcopy a UTF-8 locale, or it would garble a · separator", () => {
    expect(clipboardTools("darwin", {})[0]?.env).toEqual({ LC_ALL: "en_US.UTF-8" });
  });
});
