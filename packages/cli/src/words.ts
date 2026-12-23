import {
  CANON,
  CHARACTER_WORDS,
  DEFAULT_WORDS_SEPARATOR,
  FLOOR_BITS,
  planWords,
  SCRIPT,
  SettingsError,
  type WordPool,
} from "@passtivus/core";
import { findCharacter } from "./characters.ts";
import type { Plan } from "./generate.ts";
import { maskEnds } from "./mask.ts";
import { extrasFrom, type Options, toNumber } from "./options.ts";

/** The big-salad command: random words from the show, or from `own`, the person's own list. */
export function wordsPlan(options: Options, own?: WordPool): Plan {
  const pool = poolFor(options, own);
  const canon = toNumber(options.canon) ?? 0;
  const { words, strength, belowFloor, together, generate } = planWords({
    ...extrasFrom(options, { digits: 0, symbols: 0 }),
    words: toNumber(options.words),
    bits: toNumber(options.bits),
    canon,
    pool,
    separator: options.sep,
    noRepeats: options["no-repeats"],
    force: options.force,
  });
  // The first and last word can stay readable, if there are enough others, and those are
  // strong enough on their own. What anyone watching learns is one pick from each one's list.
  const ends = [0, words - 1].map((i) => Math.log2(i < canon ? CANON.size : pool.size));
  const withoutEnds = strength.bits - ends.reduce((sum, bits) => sum + bits, 0);
  const showsEnds = words >= 4 && !together && withoutEnds >= FLOOR_BITS;
  return {
    mode: "words",
    strength,
    belowFloor,
    together,
    separator: options.sep ?? DEFAULT_WORDS_SEPARATOR,
    masked: {
      hide: (passphrase, word) => maskEnds(passphrase, word, showsEnds),
      bitsLeft: showsEnds ? withoutEnds : strength.bits,
    },
    make: (random) => ({ passphrase: generate(random) }),
  };
}

function poolFor({ character, imported }: Options, own: WordPool | undefined): WordPool {
  if (imported) {
    if (character !== undefined) {
      throw new SettingsError("--imported and --character are two lists, so pick one");
    }
    if (own === undefined) {
      throw new SettingsError(
        "There's no word list of your own yet. To add one, use: passtivus vandelay <file>",
      );
    }
    return own;
  }
  if (character === undefined) return SCRIPT;
  const names = [...CHARACTER_WORDS.keys()];
  const name = findCharacter(character, names, {
    problem: "There's no word list for",
    advice: `There is one for ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`,
  });
  return CHARACTER_WORDS.get(name) as WordPool;
}
