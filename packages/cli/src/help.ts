import {
  DEFAULT_SYMBOLS,
  DEFAULT_WORDS_BITS,
  DEFAULT_WORDS_SEPARATOR,
  FLOOR_BITS,
  hatch,
  SUBTITLE,
  TAGLINE,
} from "@passtivus/core";

export function helpText(tinsel: boolean): string {
  const header = hatch({ type: "help" }, { tinsel }).map((line) => `${line}\n\n`);
  const aside = hatch({ type: "tinsel-help" }, { tinsel }).map((line) => `. ${line}`);
  return `${header.join("")}passtivus: ${TAGLINE}
${SUBTITLE}

Usage
  passtivus [options]          make a passphrase from random words of the show
  passtivus words [options]    the same (alias: gen)
  passtivus festivus           the pole

Strength
  -b, --bits <n>          as few words as reach this strength (default ${DEFAULT_WORDS_BITS})
  -w, --words <n>         exactly this many words; overrides --bits
      --canon <n>         take this many words from the hand-picked show words;
                          they go first, and add a little less strength each
      --digits <n>        add random digits
      --symbols <n>       add random symbols
      --symbol-set <s>    symbols to pick from (default ${DEFAULT_SYMBOLS})
      --caps <n>          capitalize this many words, picked at random
      --place <where>     put digits and symbols at the end, or at random
                          spots between words: end or random (default end)
      --force             allow less than ${FLOOR_BITS} bits, with a warning

Output
  -n, --count <n>         how many passphrases to make (default 1)
  -s, --sep <text>        what goes between words (default "${DEFAULT_WORDS_SEPARATOR}");
                          with "", every word is capitalized instead
      --copy              copy to the clipboard instead of printing
      --json              print JSON, including the strength
      --explain           show what each part adds to the strength
                          (alias: --feats-of-strength)
      --no-tinsel         no color, banner or jokes${aside.join("")}
  -h, --help              show this help
  -v, --version           show the version

When piped, only passphrases are printed.
Exit codes: 0 OK, 1 error, 2 refused as too weak.
`;
}
