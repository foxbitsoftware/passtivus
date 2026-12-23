/**
 * Famous lines, listed as pointers into the pinned transcripts instead of as text. The
 * repository then holds no dialogue, and every quote is word for word what the source
 * says, with its speaker and episode.
 */
import { containsAny, isHardToRetype, type Line, phraseFinder } from "./line-pools.ts";
import { wordsOf } from "./sentences.ts";
import { sha256 } from "./source.ts";
import type { Speech } from "./transcript.ts";

export interface Pointer {
  readonly row: number;
  /** Position of the first word in the speech, from 0, and how many words to take. */
  readonly first: number;
  readonly count: number;
  /** Start of the text's SHA-256, so a pointer that has drifted is an error. */
  readonly check: string;
  readonly episode: string;
}

/** `row:first+count  check  episode  what it's about` */
const POINTER = /^(\d+):(\d+)\+(\d+)\s+([0-9a-f]{8})\s+(S\d\dE\d\d)\s+\S/;

export function parsePointers(list: string): Pointer[] {
  return list
    .split("\n")
    .map((line, i) => ({ line: line.trim(), number: i + 1 }))
    .filter(({ line }) => line !== "" && !line.startsWith("#"))
    .map(({ line, number }) => {
      const [, row, first, count, check = "", episode = ""] = POINTER.exec(line) ?? [];
      if (episode === "") throw new Error(`Line ${number} isn't a pointer: ${line}`);
      return { row: Number(row), first: Number(first), count: Number(count), check, episode };
    });
}

export function formatPointer({ row, first, count, check, episode }: Pointer): string {
  return `${`${row}:${first}+${count}`.padEnd(12)} ${check}  ${episode}`;
}

export function lineCheck(text: string): string {
  return sha256(text).slice(0, 8);
}

/**
 * Looks up the text and the credit of every pointer, sorted by text. The credit is the
 * pointer's own, which isn't always who said it first. Lines with `banned` words are
 * refused, so a famous line has to pass the same lists as any other.
 */
export function resolveFamous(
  pointers: readonly Pointer[],
  speeches: readonly Speech[],
  banned: readonly string[],
): Line[] {
  const isBanned = containsAny(banned);
  const byRow = new Map(speeches.map((speech) => [speech.row, speech]));
  const lines = new Map<string, Line>();
  for (const pointer of pointers) {
    const { row, first, count, check, episode } = pointer;
    const speech = byRow.get(row);
    const text = wordsOf(speech?.text ?? "")
      .slice(first, first + count)
      .join(" ");
    if (!speech || speech.episode.id !== episode || lineCheck(text) !== check) {
      throw new Error(`This famous line isn't where it should be: ${formatPointer(pointer)}`);
    }
    const words = text.split(" ");
    if (words.length < 2 || /[0-9]/.test(text) || isHardToRetype(words) || isBanned(text)) {
      throw new Error(`This can't be a passphrase line: ${formatPointer(pointer)}`);
    }
    if (lines.has(text)) throw new Error(`Listed twice: ${formatPointer(pointer)}`);
    lines.set(text, { text, episode: speech.episode, character: speech.character, times: 0 });
  }
  const times = countSpeeches([...lines.keys()], speeches);
  return [...lines.values()]
    .map((line) => ({ ...line, times: times.get(line.text) ?? 0 }))
    .sort((a, b) => (a.text < b.text ? -1 : 1));
}

/** In how many speeches each of these lines is said. */
function countSpeeches(lines: readonly string[], speeches: readonly Speech[]): Map<string, number> {
  const find = phraseFinder(lines);
  const times = new Map<string, number>();
  for (const speech of speeches) {
    for (const line of find(wordsOf(speech.text).join(" "))) {
      times.set(line, (times.get(line) ?? 0) + 1);
    }
  }
  return times;
}

/** Every place where these words are said in a row. */
export function findLine(
  words: readonly string[],
  speeches: readonly Speech[],
): { pointer: Pointer; speech: Speech }[] {
  if (words.length === 0) return [];
  const text = words.join(" ");
  return speeches.flatMap((speech) => {
    const said = wordsOf(speech.text);
    const first = said.findIndex((_, i) => words.every((word, j) => said[i + j] === word));
    if (first === -1) return [];
    const { row, episode } = speech;
    const pointer = {
      row,
      first,
      count: words.length,
      check: lineCheck(text),
      episode: episode.id,
    };
    return [{ pointer, speech }];
  });
}
