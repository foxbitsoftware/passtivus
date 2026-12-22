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
export { type RefusalReason, RefusedError, SettingsError, wholeNumber } from "./errors.ts";
export { DEFAULT_SYMBOLS, type ExtrasOptions, type Place } from "./extras.ts";
export { waysToRead } from "./glue.ts";
export {
  DEFAULT_LINE_WORDS,
  DEFAULT_PHRASE_EXTRAS,
  DEFAULT_PHRASE_SEPARATOR,
  type Phrase,
  type PhraseOptions,
  type PhraseRecipe,
  planPhrase,
} from "./phrase/phrase.ts";
export {
  type Credit,
  type CreditsFile,
  type Line,
  type LineFile,
  LinePool,
  MAX_LINE_WORDS,
  MIN_LINE_WORDS,
  readLines,
} from "./phrase/pool.ts";
export type { RandomSource } from "./random.ts";
export { SUBTITLE, TAGLINE } from "./taglines.ts";
export { CANON } from "./words/canon.ts";
export { CHARACTER_WORDS } from "./words/characters.ts";
export { WordPool } from "./words/pool.ts";
export { SCRIPT } from "./words/script.ts";
export {
  DEFAULT_WORDS_BITS,
  DEFAULT_WORDS_SEPARATOR,
  planWords,
  type WordsOptions,
  type WordsRecipe,
} from "./words/words.ts";
