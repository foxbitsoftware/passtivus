import {
  CANON,
  CHARACTER_WORDS,
  type CreditsFile,
  DEFAULT_LINE_WORDS,
  type Line,
  MAX_LINE_WORDS,
  MIN_LINE_WORDS,
  SCRIPT,
  type WordPool,
} from "@passtivus/core";
import type { Host, Style } from "./host.ts";
import { CHARACTER_LENGTH, lengthsFrom, loadLines, NoLinesError } from "./lines.ts";
import { fill, hasRoomToDraw, page, sentence, TITLE, withCommand } from "./look.ts";
import type { Options } from "./options.ts";
import { tenths } from "./report.ts";

/** How many characters to list. There are hundreds, most of them with a line or two. */
const MOST_CHARACTERS = 20;

interface Pool {
  readonly name: string;
  /** What to type to use it, unless it's the default. */
  readonly option?: string;
  readonly size: number;
}

interface CharacterPools {
  readonly name: string;
  /** How many favorite words, or 0 if there's no list of them. */
  readonly words: number;
  /** How many lines of the lengths that --character uses. */
  readonly lines: number;
}

/** Everything there is to pick from. */
interface Pools {
  readonly words: readonly Pool[];
  readonly lines: readonly Pool[];
  /** Why there are no lines, if there aren't any. */
  readonly noLines?: NoLinesError;
  /** Whoever has the most lines comes first. */
  readonly characters: readonly CharacterPools[];
  /** Where the lines are from, down to the version. */
  readonly source?: string | undefined;
}

/** The pools command: how much there is to pick from, and what each pick is worth. */
export function pools(
  options: Options,
  own: WordPool | undefined,
  tinsel: boolean,
  host: Host,
): void {
  const all = findPools(own, host);
  host.stdout(options.json ? toJson(all, host) : toText(all, tinsel, host));
}

function findPools(own: WordPool | undefined, host: Host): Pools {
  const words: Pool[] = [
    { name: "script", size: SCRIPT.size },
    { name: "canon", option: "--canon <n>", size: CANON.size },
    ...(own ? [{ name: own.name, option: "--imported", size: own.size }] : []),
  ];
  try {
    const { source } = host.shelf.read("credits") as CreditsFile;
    const byLength = lengthsFrom(`${MIN_LINE_WORDS}-${MAX_LINE_WORDS}`).map((length) => ({
      name: `${length} words`,
      ...(length === String(DEFAULT_LINE_WORDS) ? {} : { option: `--length ${length}` }),
      size: loadLines([length], host).length,
    }));
    const famous = loadLines(["famous"], host).length;
    return {
      words,
      lines: [...byLength, { name: "famous", option: "--famous", size: famous }],
      characters: countCharacters(loadLines(lengthsFrom(CHARACTER_LENGTH), host)),
      source,
    };
  } catch (error) {
    if (!(error instanceof NoLinesError)) throw error;
    return { words, lines: [], noLines: error, characters: countCharacters([]) };
  }
}

function countCharacters(lines: readonly Line[]): CharacterPools[] {
  const counts = new Map([...CHARACTER_WORDS.keys()].map((name) => [name, 0]));
  for (const { credit } of lines) counts.set(credit.speaker, (counts.get(credit.speaker) ?? 0) + 1);
  return [...counts]
    .map(([name, said]) => ({
      name,
      words: CHARACTER_WORDS.get(name)?.size ?? 0,
      lines: said,
    }))
    .sort((a, b) => b.lines - a.lines);
}

function toText(all: Pools, tinsel: boolean, host: Host): string {
  const { words, lines, noLines, characters, source } = all;
  const draws = hasRoomToDraw(tinsel, host);
  const paint = (style: Style, text: string) => host.style(style, text);
  const title = (text: string) => [host.style(TITLE, text)];
  const rows = (pools: readonly Pool[]) =>
    pools.map(({ name, option, size }) =>
      [
        name.padEnd(NAME),
        cell(size),
        // One cell for each bit.
        draws ? `  ${paint("cyan", fill(bitsOf(size)).padEnd(MOST_BITS))}` : "",
        `  ${option === undefined ? paint("dim", "the default") : option}`,
      ].join(""),
    );

  const listed = characters.filter((each, i) => i < MOST_CHARACTERS || each.words > 0);
  const more = characters.length - listed.length;
  const most = Math.max(...characters.map((each) => each.lines), 1);
  const headings = `${"favorite words".padStart(NAME + CELL)}${
    lines.length > 0 ? `lines of ${CHARACTER_LENGTH} words`.padStart(CELL) : ""
  }`;
  return page(
    [
      title("Words"),
      rows(words),
      title("Lines"),
      noLines ? [`${sentence(noLines.problem)}.`, withCommand(noLines.advice, host)] : rows(lines),
      title("Characters, with --character <name>"),
      [
        paint("dim", headings),
        ...listed.map((each) => {
          const share = draws ? fill((each.lines / most) * MOST_LINES) : "";
          return [
            each.name.padEnd(NAME),
            cell(each.words),
            lines.length > 0 ? cell(each.lines) : "",
            share && `  ${paint("cyan", share)}`,
          ]
            .join("")
            .trimEnd();
        }),
        ...(more > 0 ? [paint("dim", `and ${more} more, with fewer lines`)] : []),
      ],
      ["Each pick is worth that many bits, even if an attacker knows the list."],
      [
        paint("dim", `Passtivus ${host.version}`),
        ...(source === undefined ? [] : [paint("dim", `Lines from ${shortened(source)}`)]),
      ],
    ],
    host,
  );
}

/** How many columns the parts of a row take. All of it fits in 80, with a margin. */
const NAME = 12;
const CELL = 21;
const MOST_BITS = 13;
const MOST_LINES = 18;

/** How many there are, and what a pick is worth, such as "    512    9.0 bits". */
function cell(size: number): string {
  if (size === 0) return "–".padStart(8).padEnd(CELL);
  const bits = `${bitsOf(size).toFixed(1)} bits`;
  return `${size.toLocaleString("en-US").padStart(8)}${bits.padStart(CELL - 8)}`;
}

function bitsOf(size: number): number {
  return tenths(Math.log2(size));
}

/** The first few characters of a commit are enough to find it. */
function shortened(source: string): string {
  return source.replace(/(?<=@[0-9a-f]{7})[0-9a-f]+$/, "");
}

function toJson({ words, lines, characters, source }: Pools, host: Host): string {
  const withBits = ({ name, size }: Pool) => ({ name, size, bits: bitsOf(size) });
  const document = {
    version: host.version,
    source,
    words: words.map(withBits),
    lines: lines.map(withBits),
    characters,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}
