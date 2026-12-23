/** Turns the two source tables into speeches: who said what, in which episode. */
import { parseTable } from "./csv.ts";

export interface Episode {
  readonly id: string;
  readonly title: string;
}

export interface Speech {
  /** Position in the source table, from 0. Stable, because the source is pinned. */
  readonly row: number;
  readonly episode: Episode;
  /** Ready to show in a credit line, such as "Jerry" or "Jerry & George". */
  readonly character: string;
  /** What was said, without stage directions, and with broken contractions repaired. */
  readonly text: string;
}

/** Two episodes under one ID: the source files the pilot and the next episode together. */
export interface EpisodeSplit {
  readonly id: string;
  /** The ID to give the first of the two. The second keeps `id`. */
  readonly firstId: string;
  /** The row where the second one starts. */
  readonly secondStartsAt: number;
}

export interface Transcript {
  readonly speeches: readonly Speech[];
  /** Rows left out because they hold no speech, by reason. */
  readonly skipped: Readonly<Record<string, number>>;
}

export function readTranscript(
  scriptsCsv: string,
  episodesCsv: string,
  options: { split?: EpisodeSplit | undefined; renames?: ReadonlyMap<string, string> } = {},
): Transcript {
  const findEpisode = episodeFinder(episodesCsv, options.split);
  const speeches: Speech[] = [];
  const skipped = { "stage direction": 0, "not a speaker": 0, "a web link": 0, "no words": 0 };
  const table = parseTable(scriptsCsv, ["Character", "Dialogue", "SEID"]);
  for (const [row, { Character, Dialogue, SEID }] of table.entries()) {
    const speaker = speakerName(Character, options.renames);
    const text = repairContractions(withoutStageDirections(Dialogue));
    // The source splits every script line at its first colon, so notes with a colon in
    // them look like speeches: "[Setting: Night club]", or a paragraph of narration.
    if (/^\s*[[(]/.test(Character)) skipped["stage direction"]++;
    else if (speaker === undefined) skipped["not a speaker"]++;
    else if (Dialogue.startsWith("//")) skipped["a web link"]++;
    else if (!/[a-z]/i.test(text)) skipped["no words"]++;
    else speeches.push({ row, episode: findEpisode(SEID, row), character: speaker, text });
  }
  return { speeches, skipped };
}

function episodeFinder(
  episodesCsv: string,
  split: EpisodeSplit | undefined,
): (id: string, row: number) => Episode {
  const titles = new Map<string, string[]>();
  for (const { SEID, Title } of parseTable(episodesCsv, ["SEID", "Title"])) {
    const title = Title.trim().replaceAll("&amp;", "&");
    titles.set(SEID, [...(titles.get(SEID) ?? []), title]);
  }
  const episodes = new Map<string, Episode>();
  for (const [id, [first = "", second, ...more]] of titles) {
    if (second === undefined) {
      episodes.set(id, { id, title: first });
      continue;
    }
    if (split?.id !== id || more.length > 0) {
      throw new Error(`${id} has ${more.length + 2} titles, so its credits would be ambiguous`);
    }
    episodes.set(split.firstId, { id: split.firstId, title: first });
    episodes.set(id, { id, title: second });
  }
  return (id, row) => {
    const actual = split?.id === id && row < split.secondStartsAt ? split.firstId : id;
    const episode = episodes.get(actual);
    if (!episode) throw new Error(`Row ${row} is from ${id}, which isn't in the episode list`);
    return episode;
  };
}

/**
 * Cleans up a speaker: "JERRY (to George)" and "ELAINE/JERRY" become "Jerry" and
 * "Elaine & Jerry". Returns undefined for text that isn't a name.
 */
export function speakerName(
  raw: string,
  renames: ReadonlyMap<string, string> = new Map(),
): string | undefined {
  const name = withoutStageDirections(raw)
    .replace(/[\u0091\u0092‘’`]/g, "'") // The source has some raw Windows quotes.
    .replace(/["“”]/g, "")
    .replace(/#(?=\d)/g, " #")
    .replace(/\.(?=[a-z])/gi, ". ") // "MR.THOMASSOULO"
    .replace(/,? *\btogether$/i, "")
    .toUpperCase();
  const people = name
    .split(/\s*(?:[&+/,]|\bAND\b)\s*/)
    .map((person) => person.replace(/\s+/g, " ").trim())
    .filter((person) => person !== "");
  const isName = (person: string) => /^[A-Z0-9][A-Z0-9 .'#-]{0,39}$/.test(person);
  if (people.length === 0 || people.length > 5 || !people.every(isName)) return undefined;
  return people.map((person) => titleCase(renames.get(person) ?? person)).join(" & ");
}

/** "MR. PITT" → "Mr. Pitt", "WOMAN'S VOICE" → "Woman's Voice". */
function titleCase(name: string): string {
  return name.toLowerCase().replace(/(?<![a-z0-9'])[a-z]/g, (letter) => letter.toUpperCase());
}

/** Removes (…) and […], nested ones too. One that is never closed runs to the end of the text. */
export function withoutStageDirections(text: string): string {
  let open = text;
  let before: string;
  do {
    before = open;
    open = open.replace(/\([^()]*\)|\[[^[\]]*\]/g, " "); // the innermost ones
  } while (open !== before);
  return open.replace(/[([].*$/s, " ").replace(/[)\]]/g, " ");
}

/**
 * Puts back apostrophes that the source garbled or spaced out: "I?m", "that,s", "don?t",
 * "I&Mac226;m", "how 're", "I' ll", "they re". Leaves "a.m." and "T-shirt" alone.
 */
export function repairContractions(text: string): string {
  return text
    .replaceAll("&Mac226;", "'")
    .replace(/\b(I)(?:[?,."]+|\s*['’]\s*|\s)(m|ll|ve|d)(?![\w'’-])/g, "$1'$2")
    .replace(/(n)[?,](t)(?![\w'’-])/gi, "$1'$2")
    .replace(/([a-z]{2})(?:[?,]|"?\s*['’])(s|ll|re|ve|d)(?![\w'’-])/gi, "$1'$2")
    .replace(/\b(you|we|they) (re|ve|ll)(?![\w'’-])/gi, "$1'$2");
}
