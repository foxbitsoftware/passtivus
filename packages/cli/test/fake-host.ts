import type { CreditsFile, LineFile } from "@passtivus/core";
import { numberedLines } from "../../core/test/made-up-lines.ts";
import { seeded } from "../../core/test/random-sources.ts";
import type { Host } from "../src/host.ts";

/** Made-up credits: nobody on the show is called this. */
export const CREDITS: CreditsFile = {
  episodes: [
    ["S99E01", "The Wetsuit"],
    ["S99E02", "The Gnomes"],
  ],
  characters: ["Someone", "Nobody", "Everybody"],
};

/** Stands in for the generated line files: as many lines as the real ones, all made up. */
export function fakeLineFile(name: string): CreditsFile | LineFile {
  if (name === "credits") return CREDITS;
  const [count, words] = name === "famous" ? [256, 3] : [4504, Number(name)];
  return numberedLines(count, words).map((text, i) => [text, i % 2, i % 3, 1]);
}

/** A host for tests: predictable, and it records everything the CLI does. */
export function fakeHost(overrides: Partial<Host> = {}) {
  const seen = {
    stdout: "",
    stderr: "",
    copied: [] as string[],
    settings: undefined as string | undefined,
  };
  const host: Host = {
    version: "1.2.3",
    interactive: true,
    keyboard: true,
    now: new Date(2026, 5, 1),
    random: seeded(7),
    stdout: (text) => {
      seen.stdout += text;
    },
    stderr: (text) => {
      seen.stderr += text;
    },
    style: (style, text) => `<${style}>${text}</${style}>`,
    copy: async (text) => {
      seen.copied.push(text);
      return 30;
    },
    lineFile: fakeLineFile,
    settingsFile: {
      path: "/home/art/settings.json",
      read: () => seen.settings,
      write: (text) => {
        seen.settings = text;
      },
    },
    readFile: () => "",
    readPassword: async () => "kX9#vQ2$mL7p",
    readKey: async () => "q",
    pause: async () => {},
    fullScreen: (body) => body(),
    ...overrides,
  };
  return { host, seen };
}
