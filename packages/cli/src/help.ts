import {
  DEFAULT_LINE_WORDS,
  DEFAULT_PHRASE_EXTRAS,
  DEFAULT_SYMBOLS,
  DEFAULT_WORDS_BITS,
  DEFAULT_WORDS_SEPARATOR,
  FLOOR_BITS,
  hatch,
  MAX_LINE_WORDS,
  MIN_LINE_WORDS,
  SUBTITLE,
  TAGLINE,
} from "@passtivus/core";
import type { Host } from "./host.ts";
import { CHARACTER_LENGTH } from "./lines.ts";
import { page, TITLE, wordmark } from "./look.ts";

/** The help. With tinsel, it has the name on top, and colors that make it easier to scan. */
export function helpText(tinsel: boolean, host: Host): string {
  const text = plainHelp(tinsel);
  if (!tinsel) return `passtivus: ${TAGLINE}\n${SUBTITLE}\n\n${text}`;
  const deal = hatch({ type: "help" }, { tinsel }).map((line) => host.style("bold", line));
  return `${page([wordmark(host), [...deal, TAGLINE, SUBTITLE]], host)}${paint(text, host)}\n`;
}

/** Goes by how the text below is written: titles at the left, options in a column. */
function paint(text: string, host: Host): string {
  return text
    .replace(/^[A-Z][a-z ]+$/gm, (title) => host.style(TITLE, title))
    .replace(
      /^( {2}| {6})((?:-\w, )?--[\w-]+(?: <[^>]+>)?|passtivus(?: [a-z-]+)?(?: [[<]\w+[\]>])?)(?= {2}|$)/gm,
      (_, margin, usage) => margin + host.style("cyan", usage),
    )
    .replace(/\((?:default|or: |same as|phrases: )[^()]*\)/g, (aside) =>
      // Line by line, so that no color runs through the margin.
      aside
        .split(/(\n +)/)
        .map((part) => (part.trim() === "" ? part : host.style("dim", part)))
        .join(""),
    );
}

function plainHelp(tinsel: boolean): string {
  const aside = hatch({ type: "tinsel-help" }, { tinsel }).map(
    (line) => `\n${" ".repeat(26)}${line}`,
  );
  const { digits, symbols } = DEFAULT_PHRASE_EXTRAS;
  return `Usage
  passtivus [options]            a real line from the show, plus random digits
                                 and a symbol
  passtivus regift [options]     the same, with another credit line (or: phrase)
  passtivus big-salad [options]  random words from the show, for more strength
                                 (or: words, gen)
  passtivus library-card         get the lines from the show, which phrases
                                 need; once, and online, unless you name a
                                 folder with the transcripts (or: fetch-lines)
  passtivus airing               estimate how strong a password is; asks for one
                                 without showing it, or reads it from a pipe
                                 (or: check)
  passtivus understudy           practice typing a passphrase from memory
                                 (or: rehearse)
  passtivus bookman              what there is to pick from, and who (or: pools)
  passtivus vandelay <file>      import your own word list, or settings as JSON
                                 (or: import)
  passtivus vandelay             export the saved settings, to import elsewhere
                                 (or: export)
  passtivus festivus             the pole

  After "or:" is another name for the same thing.

Phrases
      --lines <n>         how many lines to chain (default 1)
      --length <n|a-b>    words in a line: ${MIN_LINE_WORDS} to ${MAX_LINE_WORDS}, or a range such as 4-6
                          (default ${DEFAULT_LINE_WORDS})
      --famous            use the famous lines, which attackers know too

Phrases and words
      --character <name>  only what one character says: lines of ${CHARACTER_LENGTH} words, or
                          favorite words. "passtivus bookman" lists who there is

Words
  -w, --words <n>         exactly this many words; overrides --bits
      --canon <n>         take this many words from the hand-picked show words;
                          they go first, and add a little less strength each
      --imported          use your own word list, from "passtivus vandelay"
      --no-double-dip     never use the same word twice (or: --no-repeats)

Strength
  -b, --bits <n>          reach at least this strength. Words: with as few words
                          as it takes (default ${DEFAULT_WORDS_BITS}). Phrases: with random spots,
                          then more digits and symbols, then more lines
      --digits <n>        random digits to add (phrases: ${digits}, words: 0)
      --symbols <n>       random symbols to add (phrases: ${symbols}, words: 0)
      --symbol-set <s>    symbols to pick from (default ${DEFAULT_SYMBOLS})
      --caps <n>          capitalize this many words, picked at random
      --place <where>     put digits and symbols at the end, or at random
                          spots between words: end or random (default end)
      --force             allow less than ${FLOOR_BITS} bits, or a line with nothing
                          random added, with a warning

Output
  -i, --interactive       show one at a time: space for another, enter to keep
                          it, c to copy, m to mask, r to rehearse, q to quit
  -n, --count <n>         how many passphrases to make (default 1)
  -s, --sep <text>        what goes between words (default: a space in phrases,
                          "${DEFAULT_WORDS_SEPARATOR}" in words)
      --close-talker      nothing between words, and every word capitalized
                          (or: --sep "")
      --low-talker        no capitals at all; refused with --close-talker,
                          since nothing would show where a word ends
                          (or: --lowercase)
      --copy              copy to the clipboard instead of printing, and clear
                          that after 30 seconds; leaves out the credit too,
                          since it gives most of a line away
      --yada              with --copy or --interactive: show a masked version,
                          in case someone is watching (or: --mask)
      --json              print JSON, with the strength and credits; airing
                          and bookman have it too
      --feats-of-strength
                          show what each part adds to the strength
                          (or: --explain)
      --out-there         look it up in known breaches (airing has it too, and
                          --interactive then does it when you press o). This
                          goes online: Have I Been Pwned gets 5 characters of
                          its hash, which are up to 20 bits of its strength
                          (or: --breach-check)
      --defaults          leave out the settings from "passtivus vandelay"
      --no-tinsel         no color, graphics, banner or jokes${aside.join("")}
  -h, --help              show this help
  -v, --version           show the version

When piped, only passphrases are printed.
Only library-card and --out-there go online.
Exit codes: 0 OK, 1 error, 2 refused as too weak.
`;
}
