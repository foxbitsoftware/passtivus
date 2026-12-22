import {
  type Credit,
  DEFAULT_PHRASE_EXTRAS,
  hatch,
  type PhraseRecipe,
  planPhrase,
  tierFor,
} from "@passtivus/core";
import type { Plan } from "./generate.ts";
import type { Host } from "./host.ts";
import { loadPool } from "./lines.ts";
import { extrasFrom, type Options, toNumber } from "./options.ts";

/** The phrase command: a real line from the show, with random extras and a credit. */
export function phrasePlan(
  options: Options,
  { regifted, tinsel }: { readonly regifted: boolean; readonly tinsel: boolean },
  host: Host,
): Plan {
  const recipe = planPhrase({
    ...extrasFrom(options, DEFAULT_PHRASE_EXTRAS),
    pool: loadPool(options, host),
    lines: toNumber(options.lines),
    bits: toNumber(options.bits),
    separator: options.sep,
    force: options.force,
  });
  const [thanks = "Said by"] = regifted ? hatch({ type: "regift" }, { tinsel }) : ["—"];
  return {
    mode: "phrase",
    strength: recipe.strength,
    belowFloor: recipe.belowFloor,
    warning: recipe.bare
      ? "nothing random was added, so this is a quote, not a password"
      : undefined,
    make: (random) => {
      const { passphrase, credits } = recipe.generate(random);
      return { passphrase, credits };
    },
    creditLine: (credit) => `${thanks} ${creditText(credit)}`,
    ...guidance(recipe, options.famous === true, tinsel),
  };
}

function creditText({ speaker, title, episode }: Credit): string {
  return `${speaker}, "${title}" (${episode})`;
}

/** What the number means, so nobody has to read the docs to find out (PLAN.md §5). */
function guidance(
  { strength, bare }: PhraseRecipe,
  famous: boolean,
  tinsel: boolean,
): Pick<Plan, "goodFor" | "notes"> {
  const tier = tierFor(strength.bits);
  if (tier === "refused") return { notes: famous ? [famousNote(tinsel)] : [] };
  const enough = tier === "strong" || tier === "very strong";
  const notes = [
    famous
      ? famousNote(tinsel)
      : `That's against someone who knows it's from the show. Others face more work.`,
  ];
  if (!enough) notes.push("For a password manager or disk encryption, use: passtivus words");
  // Not even everyday logins, for a famous line or a bare one: those are quotes, and it
  // doesn't take a fan to guess them.
  if (famous || bare) return { notes };
  return {
    notes,
    goodFor: enough ? "good for a password manager too" : "good for everyday logins",
  };
}

function famousNote(tinsel: boolean): string {
  const [joke = "Famous lines are in public quote lists, which any attacker tries."] = hatch(
    { type: "famous" },
    { tinsel },
  );
  return joke;
}
