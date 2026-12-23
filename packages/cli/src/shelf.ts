/** Where the lines from the show are kept once `library-card` has got them. */
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { SettingsError } from "@passtivus/core";
import type { Edition } from "./library/edition.ts";
import { sha256 } from "./library/source.ts";
import { NoLinesError } from "./lines.ts";

export interface Shelf {
  /** The folder with the lines, whether it's there yet or not. */
  readonly path: string;
  /**
   * Reads a file: "2" to "12", "famous" or "credits". Throws a `NoLinesError` if it isn't exactly
   * what this version works with, so nobody gets a passphrase from lines that were changed.
   */
  read(name: string): unknown;
  /** Whether all of the files are there, and undamaged. */
  isComplete(): boolean;
  /** Puts these files there, and throws away the ones for other versions. */
  save(files: ReadonlyMap<string, string>): void;
}

/**
 * Where programs keep files on this system that can be made again, or undefined if there's no
 * such place. It's outside the package, so the lines are still there after an update.
 */
export function dataFolder(
  platform: NodeJS.Platform,
  env: { readonly LOCALAPPDATA?: string | undefined; readonly XDG_DATA_HOME?: string | undefined },
  home: string | undefined,
): string | undefined {
  if (platform === "win32") {
    const { join } = path.win32;
    const local = env.LOCALAPPDATA || (home && join(home, "AppData", "Local"));
    return local && join(local, "passtivus");
  }
  const { isAbsolute, join } = path.posix;
  // Its specification says to ignore a relative one.
  const xdg = env.XDG_DATA_HOME ?? "";
  const data = isAbsolute(xdg) ? xdg : home && join(home, ".local", "share");
  return data && join(data, "passtivus");
}

/** Each edition has a folder of its own, so that lines never get mixed up with another's. */
const FOLDER = /^lines-[0-9a-f]{8}$/;
/** The folder of an edition, or a draft of one that never got finished. */
const FOLDER_OR_DRAFT = /^lines-[0-9a-f]{8}(?:\.\w+)?$/;
/** A draft that's older than this was left behind. Others may still be written to. */
const ABANDONED = 60 * 60 * 1000;

/**
 * Reasons why a folder can't be renamed that go away by themselves. On Windows, a virus scanner
 * may be looking at the new files. Or another `library-card` has just put its folder there.
 */
const PASSING: ReadonlySet<unknown> = new Set(["EPERM", "EACCES", "EBUSY", "ENOTEMPTY", "EEXIST"]);
const PATIENCE = 5_000;

/** Only tests change these. */
interface Renaming {
  readonly rename?: (from: string, to: string) => void;
  readonly patience?: number;
}

/** `Host.shelf` for real. Without a folder, there are no lines, and none can be saved. */
export function makeShelf(
  folder: string | undefined,
  { id, lines }: Edition,
  { rename = renameSync, patience = PATIENCE }: Renaming = {},
): Shelf {
  if (folder === undefined) {
    return {
      path: "nowhere",
      read: () => {
        throw new NoLinesError();
      },
      isComplete: () => false,
      save: () => {
        throw new SettingsError("Couldn't save the lines, because there's no home folder");
      },
    };
  }

  const own = path.join(folder, `lines-${id}`);
  const others = (kind: RegExp) =>
    namesIn(folder).filter((name) => kind.test(name) && path.join(folder, name) !== own);
  const textOf = (name: string) => readFileSync(path.join(own, `${name}.json`), "utf8");
  const isIntact = (name: string, text: string) => sha256(text) === lines[name]?.sha256;
  const isComplete = () => {
    try {
      return Object.keys(lines).every((name) => isIntact(name, textOf(name)));
    } catch {
      return false;
    }
  };

  /** What isn't there, or not anymore, isn't in the way. */
  const moveAway = (from: string, to: string) => {
    try {
      rename(from, to);
    } catch (error) {
      if (codeOf(error) !== "ENOENT") throw error;
    }
  };

  /** Gives a finished draft its real name, unless another `library-card` was faster. */
  const publish = (draft: string) => {
    const deadline = Date.now() + patience;
    for (let attempt = 1; !isComplete(); attempt++) {
      // Moved out of the way, because deleting takes a while, and another one could come between.
      const old = `${draft}old${attempt}`;
      try {
        moveAway(own, old);
        rename(draft, own);
        return;
      } catch (error) {
        if (!PASSING.has(codeOf(error)) || Date.now() >= deadline) throw error;
        pause(50);
      } finally {
        discard(old);
      }
    }
  };

  return {
    path: own,
    read: (name) => {
      let text: string;
      try {
        text = textOf(name);
      } catch (error) {
        const code = codeOf(error);
        if (code !== "ENOENT" && code !== "ENOTDIR") {
          throw new NoLinesError("unreadable", `${code} in ${own}`);
        }
        throw new NoLinesError(others(FOLDER).length > 0 ? "outdated" : "missing");
      }
      if (!isIntact(name, text)) throw new NoLinesError("damaged");
      return JSON.parse(text);
    },
    isComplete,
    save: (files) => {
      const draft = `${own}.${crypto.randomUUID().slice(0, 8)}`;
      try {
        mkdirSync(folder, { recursive: true });
        // All of them or none: the folder gets its name once everything is in it. Not made with
        // mkdtemp, which would keep everybody else on this computer from reading them.
        mkdirSync(draft);
        for (const [name, text] of files) {
          writeFileSync(path.join(draft, `${name}.json`), text, { flush: true });
        }
        publish(draft);
      } catch (error) {
        throw new SettingsError(`Couldn't save the lines in ${own} (${codeOf(error)})`);
      } finally {
        discard(draft); // gone already, unless it wasn't needed
      }
      for (const name of others(FOLDER_OR_DRAFT)) {
        const leftover = path.join(folder, name);
        if (FOLDER.test(name) || isAbandoned(leftover)) discard(leftover);
      }
    },
  };
}

/** Deletes a folder if it can. If not, it's only in the way, and the lines are saved anyway. */
function discard(folder: string): void {
  try {
    rmSync(folder, { recursive: true, force: true });
  } catch {}
}

function isAbandoned(draft: string): boolean {
  const written = lstatSync(draft, { throwIfNoEntry: false })?.mtimeMs;
  return written !== undefined && Date.now() - written > ABANDONED;
}

/** Waits without letting anything else run: saving is over in no time, or it's stuck. */
function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}
