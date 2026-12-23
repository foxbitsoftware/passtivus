import {
  type Credit,
  DEFAULT_PHRASE_EXTRAS,
  DEFAULT_PHRASE_SEPARATOR,
  FLOOR_BITS,
  hatch,
  type PhraseRecipe,
  planPhrase,
  tierFor,
} from "@passtivus/core";
import type { Plan } from "./generate.ts";
import type { Host } from "./host.ts";
import { loadPool } from "./lines.ts";
import { maskEnds } from "./mask.ts";
import { extrasFrom, type Options, toNumber } from "./options.ts";

/** The phrase command: a real line from the show, with random extras and a credit. */
export function phrasePlan(
  options: Options,
  { regifted, tinsel }: { readonly regifted: boolean; readonly tinsel: boolean },
  host: Host,
): Plan {
  const { pool, character } = loadPool(options, host);
  // Most characters have too few lines for the usual recipe, so it goes as far as it takes.
  const least = character !== undefined && !options.famous ? FLOOR_BITS : undefined;
  const recipe = planPhrase({
    ...extrasFrom(options, DEFAULT_PHRASE_EXTRAS),
    pool,
    lines: toNumber(options.lines),
    bits: toNumber(options.bits) ?? least,
    separator: options.sep,
    force: options.force,
  });
  const [thanks = "Said by"] = regifted ? hatch({ type: "regift" }, { tinsel }) : ["—"];
  return {
    mode: "phrase",
    strength: recipe.strength,
    belowFloor: recipe.belowFloor,
    bare: recipe.bare,
    together: recipe.together,
    separator: options.sep ?? DEFAULT_PHRASE_SEPARATOR,
    masked: {
      hide: (passphrase, word) => maskEnds(passphrase, word, false),
      bitsLeft: recipe.strength.bits,
    },
    make: (random) => {
      const { passphrase, credits } = recipe.generate(random);
      return { passphrase, credits };
    },
    creditLine: (credit) => `${thanks} ${creditText(credit)}`,
    ...guidance(recipe, { famous: options.famous === true, character, tinsel }),
  };
}

function creditText({ speaker, title, episode }: Credit): string {
  return `${speaker}, "${title}" (${episode})`;
}

/** What the number means, so nobody has to read the docs to find out (PLAN.md §5). */
function guidance(
  { strength, bare }: PhraseRecipe,
  {
    famous,
    character,
    tinsel,
  }: { readonly famous: boolean; readonly character: string | undefined; readonly tinsel: boolean },
): Pick<Plan, "goodFor" | "notes" | "advice"> {
  const tier = tierFor(strength.bits);
  if (tier === "refused") return { notes: famous ? [famousNote(tinsel)] : [] };
  const enough = tier === "strong" || tier === "very strong";
  const secret = character === undefined ? "from the show" : `one of ${character}'s lines`;
  const notes = [
    famous
      ? famousNote(tinsel)
      : `That's against someone who knows it's ${secret}. Others face more work.`,
  ];
  const advice = enough
    ? undefined
    : "For a password manager or disk encryption, use: passtivus big-salad";
  // Not even everyday logins, for a famous line or a bare one: those are quotes, and it
  // doesn't take a fan to guess them.
  if (famous || bare) return { notes, advice };
  return {
    notes,
    advice,
    goodFor: enough ? "Good for a password manager too." : "Good for everyday logins.",
  };
}

function famousNote(tinsel: boolean): string {
  const [joke = "Famous lines are in public quote lists, which any attacker tries."] = hatch(
    { type: "famous" },
    { tinsel },
  );
  return joke;
}
