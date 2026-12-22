import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ClipboardError,
  type ClipboardTool,
  clipboardTools,
  copyToClipboard,
} from "./clipboard.ts";

// These never touch the real clipboard: small Node scripts stand in for the tools.
describe("copyToClipboard", () => {
  let folder: string;
  let file: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "passtivus-"));
    file = join(folder, "clipboard");
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const script = (code: string): ClipboardTool => ({
    command: process.execPath,
    args: ["-e", code],
    env: { FAKE_CLIPBOARD: file },
  });
  const SAVE = `fs.writeFileSync(process.env.FAKE_CLIPBOARD, fs.readFileSync(0))`;

  it("hands the text to the tool through stdin, unchanged", () => {
    copyToClipboard("no·soup\nfor-you", [script(SAVE)]);
    expect(readFileSync(file, "utf8")).toBe("no·soup\nfor-you");
  });

  it("moves on when a tool is missing or fails", () => {
    const missing = { command: "passtivus-no-such-tool", args: [] };
    copyToClipboard("newman", [missing, script("process.exit(1)"), script(SAVE)]);
    expect(readFileSync(file, "utf8")).toBe("newman");
  });

  it("says so when nothing works, without repeating the text", () => {
    const copy = () => copyToClipboard("newman", [script("process.exit(1)")]);
    expect(copy).toThrow(ClipboardError);
    expect(copy).not.toThrow("newman");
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

describe("clipboardTools", () => {
  const commands = (platform: NodeJS.Platform, env = {}) =>
    clipboardTools(platform, env).map((tool) => tool.command);

  it("knows each system's own tools", () => {
    expect(commands("darwin")).toEqual(["pbcopy"]);
    expect(commands("win32")).toEqual(["powershell.exe"]);
    expect(commands("linux")).toEqual(["xclip", "xsel", "wl-copy"]);
    expect(commands("linux", { WAYLAND_DISPLAY: "wayland-0" })[0]).toBe("wl-copy");
  });

  it("gives pbcopy a UTF-8 locale, or it would garble a · separator", () => {
    expect(clipboardTools("darwin", {})[0]?.env).toEqual({ LC_ALL: "en_US.UTF-8" });
  });
});
