import { spawnSync } from "node:child_process";

/** Copying failed, or may have. The CLI exits with 1. */
export class ClipboardError extends Error {
  override readonly name = "ClipboardError";
}

export interface ClipboardTool {
  readonly command: string;
  readonly args: readonly string[];
  /** Added to the environment the tool runs in. */
  readonly env?: Readonly<Record<string, string>>;
}

// PowerShell would otherwise read its input in the console's legacy encoding.
const WINDOWS_SCRIPT =
  "$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8); " +
  "Set-Clipboard -Value $in.ReadToEnd()";

/** Long enough for PowerShell's first start on a slow machine. */
const TIMEOUT_MS = 15_000;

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
    // Without a UTF-8 locale, pbcopy garbles anything past ASCII, such as a "·" separator.
    return [{ command: "pbcopy", args: [], env: { LC_ALL: "en_US.UTF-8" } }];
  }
  if (platform === "win32") {
    // The full path, because Windows looks for a bare name in the current folder first,
    // and a planted powershell.exe there would be handed the passphrase.
    const root = env.SystemRoot ?? "C:\\Windows";
    return [
      {
        command: `${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
        args: ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_SCRIPT],
      },
    ];
  }
  // wl-copy saves its input to a temporary file for a moment. The runtime folder is
  // private and kept in memory, so the passphrase doesn't reach the disk through /tmp.
  const wayland = {
    command: "wl-copy",
    args: [],
    ...(env.XDG_RUNTIME_DIR ? { env: { TMPDIR: env.XDG_RUNTIME_DIR } } : {}),
  };
  const x11 = [
    { command: "xclip", args: ["-selection", "clipboard"] },
    { command: "xsel", args: ["--clipboard", "--input"] },
  ];
  return env.WAYLAND_DISPLAY ? [wayland, ...x11] : [...x11, wayland];
}

/**
 * Copies text through the first tool that works. The text goes in through stdin,
 * never as an argument, because arguments show up in `ps`.
 */
export function copyToClipboard(
  text: string,
  tools: readonly ClipboardTool[] = clipboardTools(process.platform, process.env),
  timeout = TIMEOUT_MS,
): void {
  for (const { command, args, env } of tools) {
    const result = spawnSync(command, args, {
      input: text,
      // Ignored, not piped: xclip and wl-copy stay running to serve the clipboard, and
      // holding our pipes open would keep us waiting for them.
      stdio: ["pipe", "ignore", "ignore"],
      env: { ...process.env, ...env },
      timeout,
      windowsHide: true,
    });
    if (result.status === 0) return;
    // It may have copied before it got stuck, so don't claim otherwise or try another.
    if ((result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") {
      throw new ClipboardError(
        `${command} took too long, so the passphrase may or may not be on the clipboard`,
      );
    }
  }
  const names = tools.map((tool) => tool.command).join(", ");
  throw new ClipboardError(
    `Couldn't copy to the clipboard (tried ${names}), so nothing was copied or printed`,
  );
}
