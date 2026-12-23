# Passtivus

> **Passphrases for the rest of us!**
> *A passphrase generator about nothing.*

Passtivus makes memorable passphrases from a certain 1990s sitcom about nothing.

- **Phrases:** a real line from the show, word for word, with random digits and symbols mixed in, plus a credit line saying who said it and in which episode.
- **Words:** random words from the show's vocabulary, diceware-style, for when you need the most strength per word.

The jokes are decoration; the numbers are honest. Every random choice comes from a cryptographically secure source, and every result shows the strength it can guarantee against an attacker who knows exactly how Passtivus works.

## Status

The command-line version is complete (1.0), but not on npm yet. A web version is planned. The plan, the security model and the roadmap are in [PLAN.md](PLAN.md).

## Try it

You need Node.js 24 or later. From a clone of this repository:

```bash
npm ci
npm run package
npm install --global ./passtivus-core-1.0.0.tgz ./passtivus-estimate-1.0.0.tgz ./passtivus-1.0.0.tgz
passtivus library-card
passtivus
```

`passtivus library-card` gets the lines from the show: it downloads fan-made transcripts (4.5 MB) and builds the lines from them on your computer. That takes a few seconds, once. [The lines aren't part of Passtivus](#transcripts-are-not-included), so without them phrases only say what to run. Everything else works.

Install all three files in one command. With only the last one, npm would look for the others in its public registry, where they aren't published. To remove them: `npm uninstall --global passtivus @passtivus/core @passtivus/estimate`. The lines are in `~/.local/share/passtivus` (or `$XDG_DATA_HOME`, or `%LOCALAPPDATA%` on Windows).

**While it's installed, don't run a bare `npm update --global`.** The name `passtivus` isn't claimed on npm yet, so npm would replace the command with whatever anyone has published under it. Update your other tools by name instead: `npm update --global <name>`.

### Phrases

```
$ passtivus

  Serenity now, breaches never.

nobody irons a wetsuit twice 49@
  — Nobody, "The Wetsuit" (S99E01)

  █████ ▌░░░░ ░░░░░ ░░░░░ ░░░░░  22 bits · Shrinkage (weak)

  Good for everyday logins.
  That's against someone who knows it's from the show. Others face more work.

  For a password manager or disk encryption, use: passtivus big-salad
```

(That line is made up, so that this page doesn't quote the show. The real ones are real.)

| Command | What you get |
|---|---|
| `passtivus` | A 5-word line, 2 random digits and a symbol: 22 bits |
| `passtivus --place random` | The digits and the symbol land between the words: 29 bits |
| `passtivus --lines 2 --place random` | Two lines: 43 bits |
| `passtivus --length 4-6` | A line of 4 to 6 words |
| `passtivus --bits 40` | Whatever it takes to reach 40 bits |
| `passtivus --famous --place random` | A line that everyone knows, attackers included |
| `passtivus regift` | A phrase, regifted |

### Words

| Command | What you get |
|---|---|
| `passtivus big-salad` | 6 random words, such as `location-surround-aluminum-nectarine-thumb-nightclub`: 72 bits |
| `passtivus big-salad --canon 3` | The first 3 words come from a hand-picked list with more of the show in it |
| `passtivus big-salad --bits 80` | As few words as reach 80 bits |
| `passtivus big-salad --words 6 --digits 2 --symbols 1` | 6 words, then 2 random digits and a symbol |
| `passtivus big-salad --close-talker` | `EveryWordCapitalized`, with nothing in between |
| `passtivus big-salad --no-double-dip` | No word comes up twice |

### Both

| Option | What it does |
|---|---|
| `--character Kramer` | Only lines that Kramer says, or Kramer's favorite words. `passtivus bookman` lists who there is |
| `--interactive` | Shows one at a time: space for another, enter to keep it, `c` to copy, `m` to mask, `r` to rehearse, `q` to quit |
| `--copy` | Copies to the clipboard instead of printing, and clears it after 30 seconds |
| `--copy --yada` | The same, with a masked version on the screen, in case someone is watching |
| `--feats-of-strength` | Shows what each part adds to the strength |
| `--low-talker` | No capitals at all |
| `--out-there` | Looks it up in known breaches, [online](#has-it-leaked) |
| `--count 5 --json` | Five of them, as JSON |

### The names

Commands and options with a name from the show have a plain one too, and `passtivus --help` lists both. These are the commands:

| Command | Plain name | What it does |
|---|---|---|
| `passtivus regift` | `phrase` | A line from the show, like `passtivus` by itself |
| `passtivus big-salad` | `words` | Random words, tossed together |
| `passtivus library-card` | `fetch-lines` | Gets the lines from the show, once |
| `passtivus airing` | `check` | Airs its grievances with a password |
| `passtivus understudy` | `rehearse` | Practice, until you know your lines |
| `passtivus bookman` | `pools` | What's in the library |
| `passtivus vandelay <file>` | `import` | Importer… |
| `passtivus vandelay` | `export` | …exporter |

### Learning it by heart

`passtivus understudy` asks for a passphrase without showing it, then has you type it from memory five times over about two minutes. Nothing is stored.

### Your own words and settings

`passtivus vandelay words.txt` saves a word list of your own: one word per line, with or without dice numbers. Then use `passtivus big-salad --imported`.

A JSON file saves options that you'd rather not type every time:

```json
{
  "phrase": { "lines": 2, "place": "random" },
  "words": { "bits": 90 },
  "no-tinsel": true
}
```

That replaces the options you saved before, but your word list stays. What you type still wins, and `--defaults` leaves the saved settings out. Importing `{}` clears everything. `passtivus vandelay`, without a file, prints them, to import on another computer.

### Checking a password

`passtivus airing` (as in "of grievances") asks for a password without showing it, estimates how strong it is and lists what's wrong with it. It knows a line from the show when it sees one. You can also pipe one in: `pbpaste | passtivus airing`. Nothing is stored or sent anywhere, unless you add `--out-there`.

### Has it leaked?

`passtivus airing --out-there` also looks the password up in [Have I Been Pwned](https://haveibeenpwned.com/Passwords)'s list of two billion leaked ones. With `passtivus` and `passtivus big-salad` it looks up what they made, and with `--interactive` you press `o` for that.

Only the first 5 characters of the password's SHA-1 hash are sent, never the password. They still give something away: whoever sees them can rule out all but one in a million guesses, which is 20 bits. A default phrase has 22, so that leaves about 2 against anyone with access to the service's logs. So it makes the most sense for passwords you already have, and for strong ones such as those from `passtivus big-salad`. What Passtivus makes is very unlikely to have leaked. Unless it has, the result says what the lookup gave away; with `--json`, `bitsAfterLookup` is the strength that's left.

The only other thing that goes online is `passtivus library-card`, when it gets the lines. It sends nothing about you or your passwords, but GitHub sees that someone at your address downloaded the transcripts. To do without, get the two files some other way and name their folder: `passtivus library-card <folder>`.

`passtivus --help` lists every option. Good to know:

- **Piped output is passphrases only,** one per line. The strength, the credits, the banner and the jokes are for people at a terminal.
- **Below 20 bits, Passtivus refuses** (exit code 2), unless you add `--force`. It also refuses a line with nothing random added: that's a quote, not a password.
- **`--copy` clears the clipboard after 30 seconds,** unless you've copied something else by then. A clipboard manager may still remember it. On Linux it needs `xclip`, `xsel` or `wl-clipboard`.
- **`--no-tinsel`** turns off the color, the graphics, the banner and the jokes. It also suits screen readers, which may read out every block of the strength meter. `NO_COLOR=1` turns off only the color.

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
| `npm run check:package` | Pack the packages, make sure that nothing from the show ships, install them into an empty folder and run the command (needs a build) |
| `npm run guard` | Make sure no transcripts, line pools, oversized files or personal emails are tracked |
| `npm run package` | Clean, build and pack every package into a `.tgz` |
| `npm run corpus:fetch` | Download the transcripts into `corpus/`, which git ignores |
| `npm run corpus:build` | Build the lines and the word lists from them, and compare the result with the lock file |
| `npm run corpus:find -- <words>` | Find a line in the transcripts, to add it to the famous ones |

### Layout

```
packages/core      the generator: no dependencies, no Node APIs, runs in browsers too
packages/estimate  strength estimates for passtivus airing, built on zxcvbn-ts
packages/cli       the passtivus command, and the part that builds the lines
tools/             the word lists' builder, browser and install checks, leak guard and git hooks
```

### Transcripts are not included

Phrases are picked from lines that are built from fan-made transcripts. Neither is in this repository or in the packages: everyone gets them with `passtivus library-card`. `corpus/` is git-ignored, the leak guard blocks transcripts and lines in the pre-commit hook and in CI, and `check:package` looks for them in the packages. Famous lines are listed only as pointers into the transcripts, not as text.

## Disclaimer

Passtivus is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*. The show's name is used only to describe where the lines come from.

## License

[MIT](LICENSE)
