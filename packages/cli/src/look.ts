/**
 * How the output looks at a terminal: room between its parts, the strength meter, bars and
 * the wordmark. Everything here takes text and returns text.
 *
 * Two rules. A passphrase is alone on its line and starts at the very left, so that selecting
 * the line selects nothing else: no margin, no box. And color never says anything by itself,
 * since not everybody sees it.
 */
import { stripVTControlCharacters } from "node:util";
import { type Tier, tierFor } from "@passtivus/core";
import type { Host, Style } from "./host.ts";

/** Everything but a passphrase starts here. */
export const MARGIN = "  ";
/** Longer lines are hard to read, however wide the terminal is. */
const WIDEST = 80;
/** In a terminal narrower than this, not every line with a bar in it would fit. */
const ROOMY = 80;

export const TITLE: readonly Style[] = ["bold", "cyan"];
export const TIER_STYLES: Record<Tier, Style> = {
  refused: "red",
  weak: "yellow",
  fair: "cyan",
  strong: "green",
  "very strong": "green",
};

/** Lines that belong together. Without any, there's no section. */
export type Section = readonly string[];

/**
 * Puts a blank line between sections, and a margin next to them. In a pipe there's no margin,
 * and the lines stay whole.
 */
export function layOut(sections: readonly Section[], host: Host): string {
  const lay = (line: string) =>
    host.interactive
      ? wrap(line, Math.min(host.columns, WIDEST) - MARGIN.length).map((each) => MARGIN + each)
      : [line];
  return sections
    .filter((section) => section.length > 0)
    .map((section) => `${section.flatMap(lay).join("\n")}\n`)
    .join("\n");
}

/** A whole report. At a terminal, it keeps its distance from the prompts around it. */
export function page(sections: readonly Section[], host: Host): string {
  const text = layOut(sections, host);
  return host.interactive ? `\n${text}\n` : text;
}

/**
 * Breaks a line between words, and lines the rest up with the text after "✗ " and the like.
 * Words that are too long stay whole.
 */
export function wrap(line: string, width: number): string[] {
  const hang = /^ *(?:[✓✗!-] )?/.exec(stripVTControlCharacters(line))?.[0].length ?? 0;
  const lines = [""];
  let used = 0;
  for (const piece of line.match(/ +|[^ ]+/g) ?? []) {
    const { length } = stripVTControlCharacters(piece);
    if (used + length > width && used > hang && !piece.startsWith(" ")) {
      lines[lines.length - 1] = (lines.at(-1) as string).trimEnd();
      lines.push(" ".repeat(hang));
      used = hang;
    }
    lines[lines.length - 1] += piece;
    used += length;
  }
  return lines;
}

/**
 * Tells the random digits and symbols apart from the words, and changes nothing else: without
 * the styles, this is the passphrase. The separator only helps to find them.
 */
export function paintPassphrase(passphrase: string, separator: string, host: Host): string {
  const parts = passphrase.split(/([A-Za-z]+)/); // Every second one is a word.
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return host.style("bold", part);
      const start = i > 0 ? separator.length : 0;
      const end = part.length - (i < parts.length - 1 ? separator.length : 0);
      if (end <= start) return part;
      const extras = host.style(["bold", "magenta"], part.slice(start, end));
      return part.slice(0, start) + extras + part.slice(end);
    })
    .join("");
}

/** How many rows text takes at a terminal, with the one that the cursor ends up on. */
export function rowsOf(text: string, { columns }: Host): number {
  return stripVTControlCharacters(text)
    .split("\n")
    .reduce((rows, line) => rows + Math.max(Math.ceil(line.length / columns), 1), 0);
}

/** Whether to draw: only with tinsel, and where it fits. */
export function hasRoomToDraw(tinsel: boolean, host: Host): boolean {
  return tinsel && host.columns >= ROOMY;
}

/** What the meter's cells and groups are worth, in bits. Each tier starts with a new group. */
const CELL = 4;
const GROUP = 20;
const FULL = 100;

/** Such as "█████ ▌░░░░ ░░░░░ ░░░░░ ░░░░░". Rounded down, like the number next to it. */
export function meter(bits: number, host: Host): string {
  const groups = [];
  for (let from = 0; from < FULL; from += GROUP) {
    groups.push(bar((bits - from) / GROUP, GROUP / CELL, TIER_STYLES[tierFor(bits)], host));
  }
  return groups.join(" ");
}

/** A bar of this many cells, filled up to `share`, which is from 0 to 1. */
export function bar(share: number, cells: number, style: Style, host: Host): string {
  const filled = fill(share * cells).slice(0, cells);
  const rest = "░".repeat(cells - filled.length);
  return (filled && host.style(style, filled)) + (rest && host.style("dim", rest));
}

/** This many cells, rounded down to half of one. */
export function fill(cells: number): string {
  const halves = Math.floor(Math.max(cells, 0) * 2);
  return "█".repeat(halves >> 1) + (halves % 2 === 1 ? "▌" : "");
}

/** In front of what worked. */
export function done(tinsel: boolean, host: Host): string {
  return tinsel ? `${host.style("green", "✓")} ` : "";
}

/** Makes the command at the end of a line stand out, as in "To see who, use: passtivus bookman". */
export function withCommand(line: string, host: Host): string {
  return line.replace(/(?<=: )passtivus .+$/, (command) => host.style("cyan", command));
}

/** Starts with a capital, for text that errors have after "passtivus:". */
export function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What the keys do. Where they can't look like keys, it takes a colon to tell them apart. */
export function keyHints(keys: readonly (readonly [string, string])[], host: Host): string {
  const plain = host.style("inverse", "key") === "key";
  const joined = (text: string) => text.replaceAll(" ", "\u00a0"); // so that no line ends in one
  return plain
    ? keys.map(([key, does]) => `${key}: ${does}`).join(" · ")
    : keys
        .map(([key, does]) => host.style("inverse", joined(` ${key} `)) + joined(` ${does}`))
        .join("  ");
}

const WORDMARK = [
  ["                   ", "  ║", ""],
  ["█▀█ █▀█ █▀▀ █▀▀ ▀█▀", "  ║  ", "█ █ █ █ █▀▀"],
  ["█▀▀ █▀█ ▀▀█ ▀▀█  █ ", "  ║  ", "▀▄▀ █ █ ▀▀█"],
  ["▀   ▀ ▀ ▀▀▀ ▀▀▀  ▀ ", "  ║  ", " ▀  ▀▀▀ ▀▀▀"],
  ["                   ", " ▄╩▄", ""],
] as const;

/** The name, with the Festivus pole for an "I". */
export function wordmark(host: Host): Section {
  return WORDMARK.map(([left, pole, right]) =>
    [host.style("cyan", left), host.style("bold", pole), right && host.style("cyan", right)].join(
      "",
    ),
  );
}

/** The name, where there's no room for that. */
export function badge(host: Host): string {
  return host.style(["bold", "inverse"], " PASSTIVUS ");
}

/** The banner of the day: one line, or the pole with its lines next to it. */
export function poster(text: string, host: Host): Section {
  const [art = "", words] = text.split("\n\n");
  if (words === undefined) return [host.style("dim", art)];
  const pole = art.split("\n");
  const lines = words.split(/(?<=[.!]) /);
  const width = Math.max(...pole.map(({ length }) => length));
  const top = Math.floor((pole.length - lines.length) / 2);
  return pole.map((part, i) => {
    const line = lines[i - top];
    return line === undefined
      ? host.style("bold", part)
      : `${host.style("bold", part.padEnd(width))}    ${line}`;
  });
}
