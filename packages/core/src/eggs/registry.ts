/**
 * Every easter egg, in one place (PLAN.md §10). Eggs react to events and return
 * text to show next to the output. No event carries a passphrase, so an egg can't
 * change one, weaken one or leak one.
 */

import type { Tier } from "../entropy.ts";
import { TAGLINE } from "../taglines.ts";
import { FESTIVUS_POLE } from "./pole.ts";

export type EggEvent =
  /** The app starts. `now` is injected so holidays can be tested. */
  | { readonly type: "start"; readonly now: Date }
  | { readonly type: "help" }
  /** The help text describes the switch that turns all of this off. */
  | { readonly type: "tinsel-help" }
  | { readonly type: "result"; readonly tier: Tier }
  | { readonly type: "refused" }
  | { readonly type: "explain" }
  | { readonly type: "copied" }
  /** Settings this strong. It goes by the settings, since that's what strength belongs to. */
  | { readonly type: "asked"; readonly bits: number }
  /** A line's credit is on screen. Send this only where the credit itself is shown. */
  | { readonly type: "credit"; readonly episode: string }
  /** The word to show instead of a hidden one. */
  | { readonly type: "mask" }
  /** Asking for another one, again and again. */
  | { readonly type: "rerolled"; readonly times: number }
  /** Bringing settings in, or taking them out. */
  | { readonly type: "import-export" }
  /** The lines from the show have arrived. */
  | { readonly type: "library-card" }
  /** Ctrl+C, where there's something to back out of. */
  | { readonly type: "cancelled" }
  /** No separator, asked for as a close talker. */
  | { readonly type: "close-talker" }
  /** All lowercase, asked for as a low talker. */
  | { readonly type: "low-talker" }
  /** No repeated words, asked for as no double-dipping. */
  | { readonly type: "no-double-dip" }
  /** A phrase asked for as a regift. */
  | { readonly type: "regift" }
  /** A line that everyone quotes, attackers included. */
  | { readonly type: "famous" }
  /** The list of what's wrong with a password. */
  | { readonly type: "grievances" }
  /** Someone typed George's bank code. The one egg that knows what was typed. */
  | { readonly type: "bosco" }
  /** A password turned out to be in a breach. */
  | { readonly type: "leaked" }
  | { readonly type: "festivus" }
  /** A mistyped command, close enough to a real one to suggest it. */
  | { readonly type: "mistyped" };

export interface Egg {
  readonly id: string;
  /** When it appears, in plain words. */
  readonly trigger: string;
  react(event: EggEvent): string | undefined;
}

const BANNERS = [
  TAGLINE,
  "Serenity now, breaches never.",
  "Not that there's anything wrong with your old password. (There is.)",
  "Yada yada yada… you're secure.",
  "Strong enough for the Feats of Strength.",
  "Giddy-up.",
] as const;

/** "The Strike", the one with the pole. */
const FESTIVUS_EPISODE = "S09E10";

const TIER_NAMES: Record<Tier, string | undefined> = {
  refused: undefined, // the Soup Nazi handles it
  weak: "Shrinkage",
  fair: "Yada yada",
  strong: "Spongeworthy",
  "very strong": "Master of your domain",
};

export const EGGS: readonly Egg[] = [
  {
    id: "banner",
    trigger: "every start, one line per day",
    react: (event) =>
      event.type === "start" && !isFestivus(event.now)
        ? BANNERS[dayNumber(event.now) % BANNERS.length]
        : undefined,
  },
  {
    id: "festivus-day",
    trigger: "starting on December 23, local time",
    react: (event) =>
      event.type === "start" && isFestivus(event.now)
        ? `${FESTIVUS_POLE}\n\nHappy Festivus! It's a passphrase for the rest of us.`
        : undefined,
  },
  {
    id: "festivus-pole",
    trigger: "the festivus command",
    react: on("festivus", `${FESTIVUS_POLE}\n\nAluminum. Very high strength-to-weight ratio.`),
  },
  {
    id: "whats-the-deal",
    trigger: "the top of the help text",
    react: on("help", "What's the deal with passphrases?"),
  },
  {
    id: "no-tinsel",
    trigger: "the help text for --no-tinsel",
    react: on("tinsel-help", "I find tinsel distracting."),
  },
  {
    id: "strength-tiers",
    trigger: "every result",
    react: (event) => (event.type === "result" ? TIER_NAMES[event.tier] : undefined),
  },
  {
    id: "soup-nazi",
    trigger: "a refused passphrase",
    react: on("refused", "NO PASSPHRASE FOR YOU! Come back, one year."),
  },
  {
    id: "feats-of-strength",
    trigger: "the strength breakdown",
    react: on("explain", "The Feats of Strength"),
  },
  {
    id: "giddy-up",
    trigger: "a passphrase copied to the clipboard",
    react: on("copied", "Giddy-up!"),
  },
  {
    id: "thats-gold",
    trigger: "asking for 100 bits or more",
    react: (event) =>
      event.type === "asked" && event.bits >= 100
        ? "That's gold! Kenny Bania would trade you a whole dinner for it."
        : undefined,
  },
  {
    id: "festivus-miracle",
    trigger: "a line that turns out to be from the Festivus episode",
    react: (event) =>
      event.type === "credit" && event.episode === FESTIVUS_EPISODE
        ? "It's a Festivus miracle!"
        : undefined,
  },
  {
    id: "yada-yada",
    trigger: "hidden words, with --yada",
    react: on("mask", "yada"),
  },
  {
    id: "serenity-now",
    trigger: "asking for another one 10 times or more",
    react: (event) =>
      event.type === "rerolled" && event.times >= 10
        ? "Serenity now! It's a passphrase, you don't have to love it."
        : undefined,
  },
  {
    id: "vandelay",
    trigger: "passtivus vandelay, whether it imports or exports",
    react: on("import-export", "Vandelay Industries, importer/exporter."),
  },
  {
    id: "library-card",
    trigger: "passtivus library-card, once it has the lines",
    react: on(
      "library-card",
      "Take your time with these. Bookman only gets involved after 20 years.",
    ),
  },
  {
    id: "get-out",
    trigger: "Ctrl+C at a hidden prompt or in interactive mode",
    react: on("cancelled", "Get out!"),
  },
  {
    id: "close-talker",
    trigger: "--close-talker",
    react: on("close-talker", "Close talker: these words are right up in each other's faces."),
  },
  {
    id: "low-talker",
    trigger: "--low-talker",
    react: on("low-talker", "Low talker: no capitals. Listen closely, or agree to a puffy shirt."),
  },
  {
    id: "no-double-dipping",
    trigger: "--no-double-dip",
    react: on("no-double-dip", "No double-dipping: once a word is in, nobody dips it again."),
  },
  {
    id: "regift",
    trigger: "the credit line, with the regift command",
    react: on("regift", "Regifted from"),
  },
  {
    id: "everybody-knows",
    trigger: "a famous line",
    react: on("famous", "That's a famous line. Attackers know it too."),
  },
  {
    id: "airing-of-grievances",
    trigger: "what's wrong with a password, in the airing command",
    react: on("grievances", "The Airing of Grievances"),
  },
  {
    id: "bosco",
    trigger: "checking the password bosco",
    react: on("bosco", "Everyone knows your code is Bosco, George."),
  },
  {
    id: "out-there",
    trigger: "a password that has leaked, with --out-there",
    react: on("leaked", "It's out there, and it's loving every minute of it."),
  },
  {
    id: "moops",
    trigger: "a mistyped command",
    react: on("mistyped", "It's Moors, not Moops."),
  },
];

/**
 * What the eggs say about an event, in registry order. Always empty without
 * tinsel, so callers need a plain wording for anything people must know.
 */
export function hatch(event: EggEvent, options: { readonly tinsel: boolean }): string[] {
  if (!options.tinsel) return [];
  return EGGS.flatMap((egg) => egg.react(event) ?? []);
}

/** An egg that says the same thing every time. */
function on(type: EggEvent["type"], line: string): Egg["react"] {
  return (event) => (event.type === type ? line : undefined);
}

function isFestivus(now: Date): boolean {
  return now.getMonth() === 11 && now.getDate() === 23;
}

/** Counts local calendar days, so the banner changes at midnight local time. */
function dayNumber(now: Date): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}
