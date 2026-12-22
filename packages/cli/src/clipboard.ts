import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

/** Copying failed, or may have. The CLI exits with 1. */
export class ClipboardError extends Error {
  override readonly name = "ClipboardError";
}

interface Call {
  readonly command: string;
  readonly args: readonly string[];
}

/** One of the system's clipboard programs. */
export interface ClipboardTool {
  /** Copies what it gets through stdin. */
  readonly copy: Call;
  /** Prints what's on the clipboard, exactly. */
  readonly paste: Call;
  /** Empties it. Its stdin is empty as well, for tools that just copy that. */
  readonly clear: Call;
  /** Added to the environment they run in. */
  readonly env?: Readonly<Record<string, string>>;
}

// PowerShell would otherwise use the console's legacy encoding, both ways.
const WINDOWS_COPY =
  "$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8); " +
  "Set-Clipboard -Value $in.ReadToEnd()";
const WINDOWS_PASTE =
  "[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false); " +
  "[Console]::Out.Write((Get-Clipboard -Raw))";
const WINDOWS_CLEAR =
  "Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::Clear()";

/** Long enough for PowerShell's first start on a slow machine. */
const TIMEOUT_MS = 15_000;
/** Long enough for Node to start on a slow machine. */
const HELPER_TIMEOUT_MS = 5000;
/** How long a passphrase stays on the clipboard. */
const CLEAR_AFTER_SECONDS = 30;

/** The system's own clipboard programs, in the order to try them. */
export function clipboardTools(
  platform: NodeJS.Platform,
  env: {
    readonly SystemRoot?: string | undefined;
    readonly WAYLAND_DISPLAY?: string | undefined;
    readonly XDG_RUNTIME_DIR?: string | undefined;
  },
): readonly ClipboardTool[] {
  if (platform === "darwin") {
    const copy = { command: "pbcopy", args: [] };
    return [
      {
        copy,
        paste: { command: "pbpaste", args: [] },
        clear: copy,
        // Without a UTF-8 locale, they garble anything past ASCII, such as a "·" separator.
        env: { LC_ALL: "en_US.UTF-8" },
      },
    ];
  }
  if (platform === "win32") {
    // The full path, because Windows looks for a bare name in the current folder first,
    // and a planted powershell.exe there would be handed the passphrase.
    const root = env.SystemRoot ?? "C:\\Windows";
    const powershell = (script: string): Call => ({
      command: `${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
      args: ["-NoProfile", "-NonInteractive", "-Command", script],
    });
    return [
      {
        copy: powershell(WINDOWS_COPY),
        paste: powershell(WINDOWS_PASTE),
        clear: powershell(WINDOWS_CLEAR),
      },
    ];
  }
  // wl-copy saves its input to a temporary file for a moment. The runtime folder is
  // private and kept in memory, so the passphrase doesn't reach the disk through /tmp.
  const wayland: ClipboardTool = {
    copy: { command: "wl-copy", args: [] },
    paste: { command: "wl-paste", args: ["--no-newline"] },
    clear: { command: "wl-copy", args: ["--clear"] },
    ...(env.XDG_RUNTIME_DIR ? { env: { TMPDIR: env.XDG_RUNTIME_DIR } } : {}),
  };
  const xclip = (...args: string[]) => ({
    command: "xclip",
    args: ["-selection", "clipboard", ...args],
  });
  const xsel = (...args: string[]) => ({ command: "xsel", args: ["--clipboard", ...args] });
  const x11: ClipboardTool[] = [
    { copy: xclip(), paste: xclip("-out"), clear: xclip() },
    { copy: xsel("--input"), paste: xsel("--output"), clear: xsel("--clear") },
  ];
  return env.WAYLAND_DISPLAY ? [wayland, ...x11] : [...x11, wayland];
}

/** The helper for the last thing that was copied. */
let lastHelper: ChildProcess | undefined;

/**
 * Copies text, and leaves a helper behind that clears it again. Returns after how many
 * seconds, or undefined if the helper didn't get to work, so that the text stays.
 */
export async function copyForAWhile(
  text: string,
  tools: readonly ClipboardTool[] = clipboardTools(process.platform, process.env),
  seconds: number = CLEAR_AFTER_SECONDS,
): Promise<number | undefined> {
  const tool = copyToClipboard(text, tools);
  try {
    const helper = await clearLater({ text, tool, seconds });
    // It would clear the same text too early if that has just been copied again. Not any
    // sooner than this: if copying had failed, it would still have something to clear.
    lastHelper?.kill();
    lastHelper = helper;
    return seconds;
  } catch {
    return undefined;
  }
}

/**
 * Copies text through the first tool that works, and returns that. The text goes in
 * through stdin, never as an argument, because arguments show up in `ps`.
 */
export function copyToClipboard(
  text: string,
  tools: readonly ClipboardTool[],
  timeout: number = TIMEOUT_MS,
): ClipboardTool {
  for (const tool of tools) {
    const result = spawnSync(tool.copy.command, tool.copy.args, {
      input: text,
      // Ignored, not piped: xclip and wl-copy stay running to serve the clipboard, and
      // holding our pipes open would keep us waiting for them.
      stdio: ["pipe", "ignore", "ignore"],
      env: { ...process.env, ...tool.env },
      timeout,
      windowsHide: true,
    });
    if (result.status === 0) return tool;
    // It may have copied before it got stuck, so don't claim otherwise or try another.
    if ((result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") {
      throw new ClipboardError(
        `${tool.copy.command} took too long, so the passphrase may or may not be on the clipboard`,
      );
    }
  }
  const names = tools.map(({ copy }) => copy.command).join(", ");
  throw new ClipboardError(
    `Couldn't copy to the clipboard (tried ${names}), so nothing was copied or printed`,
  );
}

/** What the helper needs to know. */
export interface ClearJob {
  readonly text: string;
  readonly tool: ClipboardTool;
  readonly seconds: number;
}

/**
 * Starts clear-later.ts, which goes on after this process ends and its terminal closes. It
 * gets the text through stdin as well. Throws unless it answers that it has the job: until
 * then, it could have died without anybody noticing.
 */
async function clearLater(job: ClearJob): Promise<ChildProcess> {
  // This file's own extension: tests run the sources, and packages have only .js files.
  const script = new URL(`./clear-later${extname(import.meta.url)}`, import.meta.url);
  const helper = spawn(process.execPath, [fileURLToPath(script)], {
    detached: true,
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error("The helper didn't answer"));
      timer = setTimeout(fail, HELPER_TIMEOUT_MS);
      helper.on("error", fail);
      helper.on("exit", fail);
      helper.stdin.on("error", fail);
      helper.stdout.once("data", () => resolve());
      helper.stdin.end(JSON.stringify(job));
    });
    return helper;
  } catch (error) {
    helper.kill(); // or it might still clear what we say will stay
    throw error;
  } finally {
    clearTimeout(timer);
    helper.stdout?.destroy();
    helper.unref();
  }
}

/** Clears the clipboard if this text is still on it, and says whether it was. */
export function clearIfUnchanged(text: string, { paste, clear, env }: ClipboardTool): boolean {
  const options = {
    env: { ...process.env, ...env },
    timeout: TIMEOUT_MS,
    windowsHide: true,
  };
  const now = spawnSync(paste.command, paste.args, {
    ...options,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  // If it can't tell, it's safer to leave alone what could be something else by now.
  if (now.status !== 0 || now.stdout !== text) return false;
  spawnSync(clear.command, clear.args, {
    ...options,
    input: "",
    stdio: ["pipe", "ignore", "ignore"],
  });
  return true;
}
