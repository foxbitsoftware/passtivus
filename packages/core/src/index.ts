/**
 * Passtivus core: passphrase generation and strength math, with no dependencies.
 * Runs unchanged in Node and in browsers. See PLAN.md §5 for the rules it keeps.
 */

export { EGGS, type Egg, type EggEvent, hatch } from "./eggs/registry.ts";
export {
  FLOOR_BITS,
  type Strength,
  type StrengthPart,
  type Tier,
  tierFor,
  wholeBits,
} from "./entropy.ts";
export { RefusedError, SettingsError, wholeNumber } from "./errors.ts";
export { DEFAULT_SYMBOLS, type ExtrasOptions, type Place } from "./extras.ts";
export type { RandomSource } from "./random.ts";
export { SUBTITLE, TAGLINE } from "./taglines.ts";
export { CANON } from "./words/canon.ts";
export { WordPool } from "./words/pool.ts";
export { SCRIPT } from "./words/script.ts";
export {
  DEFAULT_WORDS_BITS,
  DEFAULT_WORDS_SEPARATOR,
  planWords,
  type WordsOptions,
  type WordsRecipe,
} from "./words/words.ts";
