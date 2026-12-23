import type { CreditsFile, LineFile } from "@passtivus/core";
import { numberedLines } from "../../core/test/made-up-lines.ts";
import { seeded } from "../../core/test/random-sources.ts";
import type { Host } from "../src/host.ts";
import type { Shelf } from "../src/shelf.ts";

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

/** A shelf that has the made-up lines, or whatever `read` gives. */
export function fakeShelf(read: Shelf["read"] = fakeLineFile): Shelf {
  return { path: "/home/art/lines", read, isComplete: () => true, save: () => {} };
}

const [START, END] = ["\x1b]", "\x07"];

/**
 * Marks styles with escape sequences that take no room, like the real ones. Only for tests about
 * color: with marks inside it, a test that something isn't on the screen would never find it.
 */
export const marked: Host["style"] = (style, text) => {
  const name = [style].flat().join(";");
  return `${START}${name}${END}${text}${START};/${name}${END}`;
};

/** Makes the marks readable, such as "<bold red>no</bold red>". */
export function tags(text: string): string {
  const [first = "", ...marks] = text.split(START);
  return marks.reduce((shown, mark) => {
    const [name = "", rest = ""] = mark.split(END);
    return `${shown}<${name.replace(/^;/, "").replaceAll(";", " ")}>${rest}`;
  }, first);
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
    columns: 200, // so that nothing wraps, except where that's the point
    rows: 24,
    now: new Date(2026, 5, 1),
    random: seeded(7),
    stdout: (text) => {
      seen.stdout += tags(text);
    },
    stderr: (text) => {
      seen.stderr += tags(text);
    },
    style: (_style, text) => text,
    redraw: undefined,
    copy: async (text) => {
      seen.copied.push(text);
      return 30;
    },
    shelf: fakeShelf(),
    download: async () => {
      throw new Error("Went online without library-card");
    },
    settingsFile: {
      path: "/home/art/settings.json",
      read: () => seen.settings,
      write: (text) => {
        seen.settings = text;
      },
    },
    readFile: () => "",
    readPassword: async () => "kX9#vQ2$mL7p",
    // Going online without being asked would fail any test.
    leakedHashes: async () => {
      throw new Error("Went online without --out-there");
    },
    readKey: async () => "q",
    pause: async () => {},
    undisturbed: (work) => work(new AbortController().signal),
    fullScreen: (body) => body(),
    ...overrides,
  };
  return { host, seen };
}
