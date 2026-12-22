# Passtivus

> **Passphrases for the rest of us!**
> *A passphrase generator about nothing.*

Passtivus makes memorable passphrases from a certain 1990s sitcom about nothing.

- **Phrases:** a real line from the show, word for word, with random digits and symbols mixed in, plus a credit line saying who said it and in which episode.
- **Words:** random words from the show's vocabulary, diceware-style, for when you need the most strength per word.

The jokes are decoration; the numbers are honest. Every random choice comes from a cryptographically secure source, and every result shows the strength it can guarantee against an attacker who knows exactly how Passtivus works.

## Status

Early development, and not on npm yet. The `passtivus` command makes words passphrases. The line pools for phrases can be built, and phrase mode itself comes next. The plan, the security model and the roadmap are in [PLAN.md](PLAN.md).

## Try it

You need Node.js 24 or later. From a clone of this repository:

```bash
npm ci && npm run package
npm install --global ./passtivus-core-0.1.0.tgz ./passtivus-0.1.0.tgz
passtivus
```

Install both files in one command. With only the second, npm would look for the first in its public registry, where it isn't published. To remove them: `npm uninstall --global passtivus @passtivus/core`.

**While it's installed, don't run a bare `npm update --global`.** These names aren't claimed on npm yet, so npm would replace Passtivus with whatever anyone has published under them. Update your other tools by name instead: `npm update --global <name>`.

```
$ passtivus
Serenity now, breaches never.

location-surround-aluminum-nectarine-thumb-nightclub

72 bits · Spongeworthy (strong)
```

(Don't use that one. It's in a README.)

| Command | What you get |
|---|---|
| `passtivus` | 6 random words: 72 bits |
| `passtivus --canon 3` | The first 3 words come from a hand-picked list with more of the show in it |
| `passtivus --bits 80` | As few words as reach 80 bits |
| `passtivus --words 6 --digits 2 --symbols 1` | 6 words, then 2 random digits and a symbol |
| `passtivus --words 6 --digits 2 --place random` | The digits land at random spots: 83 bits, instead of 78 with both at the end |
| `passtivus --sep ""` | `EveryWordCapitalized`, with nothing in between |
| `passtivus --explain` | What each part adds to the strength |
| `passtivus --copy` | Copied to the clipboard instead of printed |
| `passtivus --count 5 --json` | Five of them, as JSON |

`passtivus --help` lists every option. Good to know:

- **Piped output is passphrases only,** one per line. The strength, the banner and the jokes are for people at a terminal.
- **Below 20 bits, Passtivus refuses** (exit code 2), unless you add `--force`.
- **`--copy` leaves the passphrase on the clipboard** until you copy something else. On Linux it needs `xclip`, `xsel` or `wl-clipboard`.
- **`--no-tinsel`** turns off the color, the banner and the jokes.

## Development

You need Node.js 24 or later.

```bash
npm ci                 # install (dependency install scripts are disabled in .npmrc)
npm run setup:hooks    # once per clone: turn on the git hooks (leak guard, secret scan, lint)
npm run check          # lint, type-check, test, browser and install checks, leak guard: what CI runs
```

| Script | What it does |
|---|---|
| `npm run build` | Compile every package to `dist/` |
| `npm test` | Run the tests (`npm run test:watch` to keep them running) |
| `npm run lint` | Lint and format-check with Biome (`npm run format` fixes what it can) |
| `npm run typecheck` | Build, then type-check the tests and tools |
| `npm run check:browser` | Bundle the built core for browsers and run it without Node (needs a build) |
| `npm run check:package` | Pack the packages, install them into an empty folder and run the command (needs a build) |
| `npm run guard` | Make sure no transcripts, line pools, oversized files or personal emails are tracked |
| `npm run package` | Clean, build and pack every package into a `.tgz` |
| `npm run corpus:fetch` | Download the transcripts into `corpus/`, which git ignores |
| `npm run corpus:build` | Build the line pools and the script wordlist from them |
| `npm run corpus:find -- <words>` | Find a line in the transcripts, to add it to the famous ones |

### Layout

```
packages/core   the generator: no dependencies, no Node APIs, runs in browsers too
packages/cli    the passtivus command
tools/          the corpus builder, browser and install checks, leak guard and git hooks
```

### Transcripts are not included

Phrase mode builds its line pools from fan-made transcripts. They stay out of this repository: `corpus/` and the generated pools are git-ignored, and the leak guard blocks them in the pre-commit hook and in CI. Famous lines are listed only as pointers into the transcripts, not as text.

## Disclaimer

Passtivus is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*. The show's name is used only to describe where the lines come from.

## License

[MIT](LICENSE)
