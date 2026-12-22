/**
 * A list of distinct lowercase words to pick from. The constructor is the only way
 * to make one, so any pool that exists is safe to count: `log2(size)` bits a pick.
 */
export class WordPool {
  readonly #words: readonly string[];
  /** Short name used in strength breakdowns, such as "canon". */
  readonly name: string;

  constructor(name: string, words: Iterable<string>) {
    const list = [...words];
    if (list.length === 0) throw new RangeError(`The "${name}" word pool is empty`);
    // Letters only: separators, digits and symbols must stay tellable from words.
    const bad = list.find((word) => !/^[a-z]+$/.test(word));
    if (bad !== undefined) {
      throw new RangeError(`The "${name}" word pool has "${bad}", which isn't all lowercase a–z`);
    }
    // A repeated word would be picked more often, and would inflate the count.
    const seen = new Set<string>();
    for (const word of list) {
      if (seen.has(word)) throw new RangeError(`The "${name}" word pool has "${word}" twice`);
      seen.add(word);
    }
    this.name = name;
    // Frozen, because `words` hands this list out: a pool that shrank or gained a
    // repeat after its strength was counted would be weaker than the number shown.
    this.#words = Object.freeze(list);
  }

  get size(): number {
    return this.#words.length;
  }

  get words(): readonly string[] {
    return this.#words;
  }
}
