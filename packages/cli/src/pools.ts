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
import type { Host } from "./host.ts";
import { CHARACTER_LENGTH, lengthsFrom, loadLines, NoLinesError } from "./lines.ts";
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
  /** Empty if this copy was built without the show's lines. */
  readonly lines: readonly Pool[];
  /** Whoever has the most lines comes first. */
  readonly characters: readonly CharacterPools[];
  /** Where the lines are from, down to the version. */
  readonly source?: string | undefined;
}

/** The pools command: how much there is to pick from, and what each pick is worth. */
export function pools(options: Options, own: WordPool | undefined, host: Host): void {
  const all = findPools(own, host);
  host.stdout(options.json ? toJson(all, host) : toText(all, host));
}

function findPools(own: WordPool | undefined, host: Host): Pools {
  const words: Pool[] = [
    { name: "script", size: SCRIPT.size },
    { name: "canon", option: "--canon <n>", size: CANON.size },
    ...(own ? [{ name: own.name, option: "--imported", size: own.size }] : []),
  ];
  try {
    const { source } = host.lineFile("credits") as CreditsFile;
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
    if (error instanceof NoLinesError) return { words, lines: [], characters: countCharacters([]) };
    throw error;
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

function toText({ words, lines, characters, source }: Pools, host: Host): string {
  const title = (text: string) => host.style("cyan", text);
  const rows = (pools: readonly Pool[]) =>
    pools.map(({ name, option = "the default", size }) => `${row(name, size)}   ${option}`);

  const listed = characters.filter((each, i) => i < MOST_CHARACTERS || each.words > 0);
  const more = characters.length - listed.length;
  const report = [
    title("Words"),
    ...rows(words),
    "",
    title("Lines"),
    ...(lines.length > 0
      ? rows(lines)
      : ["  None: this copy was built without them. The README says how to add them."]),
    "",
    title("Characters, with --character <name>"),
    `${"favorite words".padStart(36)}${lines.length > 0 ? `lines of ${CHARACTER_LENGTH} words`.padStart(23) : ""}`,
    ...listed.map((each) => row(each.name, each.words, ...(lines.length > 0 ? [each.lines] : []))),
    ...(more > 0 ? [`  and ${more} more, with fewer lines`] : []),
    "",
    "Each pick is worth that many bits, even if an attacker knows the list it's from.",
    "",
    `Passtivus ${host.version}`,
    ...(source === undefined ? [] : [`Lines from ${shortened(source)}`]),
  ];
  return `${report.join("\n")}\n`;
}

/** Such as "  canon             512    9.0 bits", with a pair of cells for each size. */
function row(name: string, ...sizes: readonly number[]): string {
  const cells = sizes.map((size) =>
    size === 0
      ? "–".padStart(9).padEnd(23)
      : `${size.toLocaleString("en-US").padStart(9)}${bitsOf(size).toFixed(1).padStart(8)} bits `,
  );
  return `  ${name.padEnd(12)}${cells.join("")}`.trimEnd();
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
