import { planWords } from "@passtivus/core";
import type { Plan } from "./generate.ts";
import { extrasFrom, type Options, toNumber } from "./options.ts";

/** The words command: random words from the show. */
export function wordsPlan(options: Options): Plan {
  const recipe = planWords({
    ...extrasFrom(options, { digits: 0, symbols: 0 }),
    words: toNumber(options.words),
    bits: toNumber(options.bits),
    canon: toNumber(options.canon),
    separator: options.sep,
    force: options.force,
  });
  return {
    mode: "words",
    strength: recipe.strength,
    belowFloor: recipe.belowFloor,
    make: (random) => ({ passphrase: recipe.generate(random) }),
  };
}
