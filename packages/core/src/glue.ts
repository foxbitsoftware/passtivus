/**
 * What it costs to leave nothing between words, not even capitals: "pen" + "dant" then reads
 * the same as "pendant", so an attacker gets several picks with one guess (PLAN.md §5, rule 4).
 */

/**
 * At most how many ways there are to read `count` texts that run together. The real number
 * is often smaller, so a strength that allows for this many is never overstated.
 *
 * Wherever a text starts, every text that could be there starts the next longer one, as in
 * "art", "artist", "artistic". So there are never more choices than the longest such chain,
 * and the last text has to be whatever is left. The same goes for reading backwards.
 */
export function waysToRead(texts: Iterable<string>, count: number): number {
  const times = new Map<string, number>();
  for (const text of texts) times.set(text, (times.get(text) ?? 0) + 1);
  const backwards = new Map([...times].map(([text, n]) => [[...text].reverse().join(""), n]));
  const same = [...times.values()].reduce((a, b) => Math.max(a, b), 1);
  return Math.min(longestChain(times), longestChain(backwards)) ** (count - 1) * same;
}

/** The most texts that any one text starts with, itself included. */
function longestChain(times: ReadonlyMap<string, number>): number {
  let longest = 1;
  for (const text of times.keys()) {
    let chain = 0;
    for (let end = 1; end <= text.length; end++) chain += times.get(text.slice(0, end)) ?? 0;
    longest = Math.max(longest, chain);
  }
  return longest;
}
