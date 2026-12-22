/** The shortest and longest lines that the corpus builder makes pools of. */
export const MIN_LINE_WORDS = 2;
export const MAX_LINE_WORDS = 12;

/** Who said a line first, and where: a memory hook to show next to a passphrase. */
export interface Credit {
  readonly speaker: string;
  /** Such as "S05E14". */
  readonly episode: string;
  readonly title: string;
}

export interface Line {
  /** Lowercase words with single spaces between them. */
  readonly text: string;
  readonly credit: Credit;
}

/** What a generated `lines/<n>.json` or `famous.json` holds. */
export type LineFile = readonly (readonly [
  text: string,
  episode: number,
  character: number,
  times: number,
])[];

/** What the generated `credits.json` holds: the tables that line files point into. */
export interface CreditsFile {
  /** Which transcripts the lines are from, down to the version. */
  readonly source?: string;
  readonly episodes: readonly (readonly [id: string, title: string])[];
  readonly characters: readonly string[];
}

/** Puts lines and their credits back together. Hosts load the files; core only reads them. */
export function readLines(file: LineFile, { episodes, characters }: CreditsFile): Line[] {
  return file.map(([text, episodeIndex, characterIndex]) => {
    const episode = episodes[episodeIndex];
    const speaker = characters[characterIndex];
    if (episode === undefined || speaker === undefined) {
      throw new RangeError("A line has no credit: these files aren't from the same build");
    }
    return { text, credit: { speaker, episode: episode[0], title: episode[1] } };
  });
}

/**
 * A list of distinct lines to pick from. As with `WordPool`, the constructor is the only
 * way to make one, so any pool that exists is safe to count: `log2(size)` bits a pick.
 */
export class LinePool {
  /** What to call one of its lines in a strength breakdown, such as "famous line". */
  readonly noun: string;
  readonly lines: readonly Line[];
  /** Every word count there is in the pool, shortest first. */
  readonly lengths: readonly number[];
  /**
   * Whether you can always tell where one line ends and the next begins. True if no line
   * starts with another whole line, which pools of a single length always satisfy.
   */
  readonly endsAreClear: boolean;

  constructor(noun: string, lines: Iterable<Line>) {
    // Frozen copies, for the reason given in `WordPool`.
    const list = Array.from(lines, ({ text, credit }) => Object.freeze({ text, credit }));
    if (list.length === 0) throw new RangeError(`The "${noun}" pool is empty`);
    const seen = new Set<string>();
    for (const { text } of list) {
      // Letters only: separators, digits and symbols must stay tellable from words. The
      // messages don't quote the line, since errors can end up in logs.
      if (!/^[a-z]+( [a-z]+)*$/.test(text)) {
        throw new RangeError(`The "${noun}" pool has a line that isn't just lowercase words`);
      }
      if (seen.has(text)) throw new RangeError(`The "${noun}" pool has the same line twice`);
      seen.add(text);
    }
    this.noun = noun;
    this.lines = Object.freeze(list);
    const lengths = new Set(list.map(({ text }) => text.split(" ").length));
    this.lengths = Object.freeze([...lengths].sort((a, b) => a - b));
    this.endsAreClear = lengths.size === 1 || !list.some(({ text }) => startsWithLine(text, seen));
  }

  get size(): number {
    return this.lines.length;
  }
}

function startsWithLine(text: string, lines: ReadonlySet<string>): boolean {
  for (let end = text.indexOf(" "); end !== -1; end = text.indexOf(" ", end + 1)) {
    if (lines.has(text.slice(0, end))) return true;
  }
  return false;
}
