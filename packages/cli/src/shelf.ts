/** Where the lines from the show are kept once `library-card` has got them. */
import {
  mkdirSync,
  mkdtempSync,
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

/** `Host.shelf` for real. Without a folder, there are no lines, and none can be saved. */
export function makeShelf(folder: string | undefined, { id, lines }: Edition): Shelf {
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
  return {
    path: own,
    read: (name) => {
      let text: string;
      try {
        text = textOf(name);
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        if (code !== "ENOENT" && code !== "ENOTDIR") {
          throw new SettingsError(`Couldn't read the lines in ${own} (${code})`);
        }
        throw new NoLinesError(others(FOLDER).length > 0 ? "outdated" : "missing");
      }
      if (!isIntact(name, text)) throw new NoLinesError("damaged");
      return JSON.parse(text);
    },
    isComplete: () => {
      try {
        return Object.keys(lines).every((name) => isIntact(name, textOf(name)));
      } catch {
        return false;
      }
    },
    save: (files) => {
      let draft: string | undefined;
      try {
        mkdirSync(folder, { recursive: true });
        // All of them or none: the folder gets its name once everything is in it.
        draft = mkdtempSync(`${own}.`);
        for (const [name, text] of files) {
          writeFileSync(path.join(draft, `${name}.json`), text, { flush: true });
        }
        rmSync(own, { recursive: true, force: true });
        renameSync(draft, own);
        for (const name of others(FOLDER_OR_DRAFT)) {
          rmSync(path.join(folder, name), { recursive: true, force: true });
        }
      } catch (error) {
        if (draft !== undefined) rmSync(draft, { recursive: true, force: true });
        const { code } = error as NodeJS.ErrnoException;
        throw new SettingsError(`Couldn't save the lines in ${own} (${code})`);
      }
    },
  };
}

function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}
