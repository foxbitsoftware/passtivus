/** Splits speeches into sentences, and writes them the way a passphrase shows them. */

export interface Sentence {
  /** Lowercase words, without punctuation or apostrophes: "dont do that". */
  readonly words: readonly string[];
  /** Whether it stops before it's finished: "so I was just--". */
  readonly cutOff: boolean;
}

/** Marks the end of a sentence that a speaker trailed off from. */
const TRAILING = "\u0001";
/** Marks the end of a sentence that was interrupted. */
const CUT = "\u0002";

const TITLES = /\b(mr|mrs|ms|dr|st|jr|sr|vs|mt|lt|sgt|capt|col|gen|prof|rev|ave|etc)\./gi;

/**
 * Words that can't end a sentence. A line that ends on one was cut short, whatever the
 * punctuation says.
 */
const NEVER_LAST = new Set(
  `i a an the and or but because if my your our their im youre hes shes theyre ive youve weve
   theyve whos im youll theyll`.split(/\s+/),
);
/** Words that can end a sentence, but usually don't when the speaker trails off. */
const RARELY_LAST = new Set(
  `to of with for at in on by from about into is was are were be been am that this so its just
   very really not would could should can will has have had do did does you he she we they it who
   which when where while until as like than then his her its thats theres heres whats id ill
   gonna wanna gotta these those some any every no`.split(/\s+/),
);

export function sentencesOf(speech: string): Sentence[] {
  const marked = speech
    .replace(TITLES, "$1")
    // Initials: "I.D." → "ID", and "J. Peterman" → "J Peterman". "So do I. You…" stays.
    .replace(/(?<![a-z])[a-z](?:\.[a-z])+\.?(?![a-z])/gi, (letters) => {
      const dot = letters.endsWith(".") ? "." : "";
      return letters.replaceAll(".", "") + dot;
    })
    .replace(/\b([ap]m)\. (?=[a-z])/g, "$1 ")
    .replace(/(?<![A-Za-z'’])([A-HJ-Z])\. (?=[A-Z][a-z])/g, "$1 ")
    // An ellipsis is a pause, unless a new sentence clearly starts after it.
    .replace(/(?:\.{2,}|…)["'”’\s]*(?=[A-Z](?!['’]|\b))/g, `${TRAILING}`)
    .replace(/(?:\.{2,}|…)["'”’\s]*$/, TRAILING)
    .replace(/\.{2,}|…/g, " ")
    // So is a dash, except at the end, where someone was interrupted.
    .replace(/\s*(?:--+|[-–—])["'”’\s]*(?=$|[.!?;])/g, CUT)
    .replace(/--+|\s[-–—]\s/g, " ");

  return marked
    .split(new RegExp(`(?<=[.!?;${TRAILING}${CUT}])`))
    .map((raw) => ({ words: wordsOf(raw), end: raw.at(-1) }))
    .filter(({ words }) => words.length > 0)
    .map(({ words, end }) => ({ words, cutOff: isCutOff(words, end) }));
}

function isCutOff(words: readonly string[], end: string | undefined): boolean {
  const last = words.at(-1) as string;
  if (end === CUT || NEVER_LAST.has(last)) return true;
  const finished = end !== undefined && ".!?;".includes(end);
  return !finished && RARELY_LAST.has(last);
}

/** Every word in a text, in order: lowercase, unaccented, with apostrophes dropped. */
export function wordsOf(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
}
