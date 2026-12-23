import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fakeHost, fakeShelf } from "../test/fake-host.ts";
import { EXIT, run } from "./cli.ts";
import type { Host } from "./host.ts";
import type { LineConfig } from "./library/config.ts";
import { LibraryError } from "./library/download.ts";
import { makeEdition } from "./library/edition.ts";
import { lineCheck, parsePointers } from "./library/famous.ts";
import { buildLineFiles, readSpeeches } from "./library/line-files.ts";
import { SOURCE, sha256 } from "./library/source.ts";
import { libraryCard } from "./library-card.ts";

const fixture = (name: string) =>
  readFileSync(
    new URL(`../../../tools/corpus-builder/fixtures/sample-${name}.csv`, import.meta.url),
    "utf8",
  );
const TEXTS = { "scripts.csv": fixture("scripts"), "episode_info.csv": fixture("episodes") };
const CONFIG: LineConfig = {
  split: { id: "S01E01", firstId: "S01E00", secondStartsAt: 4 },
  speakers: new Map([["BORSI", "BORIS"]]),
  common: ["you", "know", "what", "i", "mean"],
  keptOut: ["purple"],
  misspelled: [],
  famous: parsePointers(`5:0+4 ${lineCheck("polish the trombone gently")} S01E01 a request`),
};

/** An edition whose transcripts are the made-up ones. */
const fileOf = (name: keyof typeof TEXTS) => ({
  name,
  bytes: Buffer.byteLength(TEXTS[name]),
  sha256: sha256(TEXTS[name]),
});
const source = { ...SOURCE, scripts: fileOf("scripts.csv"), episodes: fileOf("episode_info.csv") };
const { speeches } = readSpeeches(
  { scripts: TEXTS["scripts.csv"], episodes: TEXTS["episode_info.csv"] },
  CONFIG,
);
const { files, entries } = buildLineFiles(speeches, CONFIG, source.id);
const EDITION = makeEdition(source, entries);

/** Runs the command where there are no lines yet. */
async function getCard(overrides: Partial<Host> = {}, folder?: string, tinsel = true) {
  const saved: ReadonlyMap<string, string>[] = [];
  const { host, seen } = fakeHost({
    shelf: { ...fakeShelf(), isComplete: () => false, save: (all) => saved.push(all) },
    download: async ({ name }, { tell }) => {
      const text = TEXTS[name as keyof typeof TEXTS];
      tell?.(Buffer.byteLength(text));
      return text;
    },
    ...overrides,
  });
  const error = await libraryCard(folder, tinsel, host, EDITION, CONFIG).catch((e: Error) => e);
  return { ...seen, saved, error };
}

describe("library-card", () => {
  it("downloads the transcripts, builds the lines and keeps them", async () => {
    const { saved, stdout, error } = await getCard();
    expect(error).toBeUndefined();
    expect(saved).toEqual([files]);
    const { famous, credits, ...others } = entries;
    const lines = Object.values(others).reduce((sum, { size }) => sum + size, 0);
    expect(lines).toBeGreaterThan(3);
    expect(stdout).toBe(
      `
  Take your time with these. Bookman only gets involved after 20 years.

  ✓ Got ${lines} lines from the show, and 1 famous ones.
    That's all it takes: from now on, phrases work offline.

  For your first one: passtivus --interactive

  They're in /home/art/lines

`,
    );
  });

  it("says how far along it is, on a line that's gone afterwards", async () => {
    const redraw = vi.fn();
    const { stderr } = await getCard({
      redraw,
      download: async ({ name, bytes }, { tell }) => {
        for (let i = 0; i < bytes; i++) tell?.(1);
        return TEXTS[name as keyof typeof TEXTS];
      },
    });
    const percents = Array.from({ length: 100 }, (_, i) => ` ${i + 1}%`);
    // Each only once, even though it hears about every byte.
    expect(redraw.mock.calls.map(([line]) => line)).toEqual([
      ...["", ...percents].map((done) => `  Getting the transcripts…${done}`),
      "",
    ]);
    expect(stderr).toBe("");
  });

  it("doesn't count backwards when a download starts over", async () => {
    const redraw = vi.fn();
    await getCard({
      redraw,
      download: async ({ name, bytes }, { tell }) => {
        for (const more of [bytes - 1, 1 - bytes, bytes]) tell?.(more);
        return TEXTS[name as keyof typeof TEXTS];
      },
    });
    const percents = redraw.mock.calls.map(([line]) => Number(/(\d+)%/.exec(line)?.[1] ?? -1));
    const shown = percents.filter((percent) => percent >= 0);
    expect(shown).toEqual([...new Set(shown)].sort((a, b) => a - b));
    expect(shown.at(-1)).toBe(100);
  });

  it("says once that it's busy where that can't be done, and nothing in a pipe", async () => {
    expect((await getCard({}, undefined, false)).stderr).toBe("  Getting the transcripts…\n");
    const piped = await getCard({ interactive: false }, undefined, false);
    expect(piped.stderr).toBe("");
    expect(piped.stdout).toMatch(/^Got \d+ lines from the show/);
    expect(piped.stdout).not.toContain("Bookman");
  });

  it("does nothing the second time", async () => {
    const save = vi.fn();
    const download = vi.fn();
    const { stdout } = await getCard({ shelf: { ...fakeShelf(), save }, download });
    expect(stdout).toContain("✓ You already have the lines from the show.");
    expect(save).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("takes them from a folder instead, without going online", async () => {
    const readFile = vi.fn((path: string) => TEXTS[basename(path) as keyof typeof TEXTS]);
    const download = vi.fn();
    const { saved } = await getCard({ readFile, download }, join("my", "folder"));
    expect(saved).toEqual([files]);
    expect(readFile.mock.calls.map(([path]) => dirname(path))).toEqual(
      Array(2).fill(join("my", "folder")),
    );
    expect(download).not.toHaveBeenCalled();
  });

  it("refuses other transcripts, wherever they're from", async () => {
    const online = await getCard({ download: async () => "tampered" });
    expect(online.error).toBeInstanceOf(LibraryError);
    expect(String(online.error)).toContain("isn't the one that Passtivus knows");
    const local = await getCard({ readFile: () => "something else" }, "folder");
    expect(String(local.error)).toContain("isn't the version that Passtivus knows");
    expect(String(local.error)).toContain(SOURCE.page);
    expect([online.saved, local.saved]).toEqual([[], []]);
  });

  it("stops the other download when one fails", async () => {
    let stopped = false;
    const { error, saved } = await getCard({
      download: ({ name }, { signal }) =>
        name === "episode_info.csv"
          ? Promise.reject(new LibraryError("no luck"))
          : new Promise((_, reject) => {
              signal?.addEventListener("abort", () => {
                stopped = true;
                reject(new LibraryError("stopped"));
              });
            }),
    });
    expect(String(error)).toContain("no luck");
    expect(stopped).toBe(true);
    expect(saved).toEqual([]);
  });

  it("saves nothing if the lines aren't what this version works with", async () => {
    const save = vi.fn();
    const { host } = fakeHost({
      shelf: { ...fakeShelf(), isComplete: () => false, save },
      readFile: (path) => TEXTS[basename(path) as keyof typeof TEXTS],
    });
    const other = makeEdition(source, { ...entries, "3": { size: 1, sha256: "another" } });
    await expect(libraryCard("folder", true, host, other, CONFIG)).rejects.toThrow(
      "The lines came out different than they should (3), so nothing was saved.",
    );
    expect(save).not.toHaveBeenCalled();
  });
});

describe("on the command line", () => {
  const noLines = { shelf: { ...fakeShelf(), isComplete: () => false } };
  const type = async (argv: string[], overrides: Partial<Host> = {}) => {
    const { host, seen } = fakeHost({ ...noLines, ...overrides });
    return { code: await run(argv, host), ...seen };
  };

  it("goes by both of its names", async () => {
    for (const name of ["library-card", "fetch-lines"]) {
      const { code, stdout } = await type([name], { shelf: fakeShelf() });
      expect(code).toBe(EXIT.ok);
      expect(stdout).toContain("You already have the lines from the show.");
    }
  });

  it("explains what went wrong, line by line", async () => {
    const download = async () => {
      throw new LibraryError("No luck.\nThen name their folder: passtivus library-card <folder>");
    };
    expect(await type(["library-card"], { download })).toMatchObject({
      code: EXIT.error,
      stdout: "",
      stderr:
        "  Getting the transcripts…\n" +
        "passtivus: No luck.\nThen name their folder: passtivus library-card <folder>\n",
    });
  });

  it("really knows the pinned transcripts, and takes nothing else for them", async () => {
    const readFile = (path: string) => TEXTS[basename(path) as keyof typeof TEXTS];
    const { code, stderr } = await type(["library-card", "folder"], { readFile });
    expect(code).toBe(EXIT.error);
    expect(stderr).toContain(`scripts.csv" isn't the version that Passtivus knows.`);
  });

  it("takes one folder, and no options that would do nothing", async () => {
    expect((await type(["library-card", "a", "b"])).stderr).toContain("takes one folder at a time");
    expect((await type(["library-card", "--json"])).stderr).toContain("doesn't take --json");
    expect((await type(["library-card", "--famous"])).stderr).toContain("--famous only works with");
  });

  it("works with broken settings, since it needs none", async () => {
    const settingsFile = { path: "/home/art/settings.json", read: () => "{", write: () => {} };
    const { code } = await type(["library-card"], { shelf: fakeShelf(), settingsFile });
    expect(code).toBe(EXIT.ok);
  });
});
