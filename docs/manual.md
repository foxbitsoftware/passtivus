# The manual

What each command and option does, in plain words. The [README](../README.md) has the tour, and `passtivus --help` lists every option.

[Install](#install) · [Phrases](#phrases) · [Words](#words) · [Both](#both) · [The names](#the-names) · [Learning it by heart](#learning-it-by-heart) · [Your own words and settings](#your-own-words-and-settings) · [Checking a password](#checking-a-password) · [Has it leaked?](#has-it-leaked) · [Good to know](#good-to-know) · [Where things are kept](#where-things-are-kept)

## Install

You need [Node.js](https://nodejs.org) 24 or later.

> **Not on npm yet.** Until it is, use [a clone](#from-a-clone), and don't run a bare `npm update --global` while it's installed. The name `passtivus` isn't claimed on npm, so npm would replace the command with whatever anyone has published under it. Update your other tools by name instead: `npm update --global <name>`.

```bash
npm install --global passtivus
passtivus library-card
```

`passtivus library-card` gets the lines from the show: it downloads fan-made transcripts (4.5 MB) and builds the lines from them on your computer. That takes a few seconds, once. The lines aren't part of Passtivus, so without them phrases only say what to run. Everything else works. If an update changes the lines, Passtivus asks you to run it again.

To get the lines without going online, find the two transcript files some other way and name their folder: `passtivus library-card <folder>`. It only takes the version that it knows.

### From a clone

```bash
npm ci
npm run package
npm install --global ./passtivus-core-1.0.0.tgz ./passtivus-estimate-1.0.0.tgz ./passtivus-1.0.0.tgz
passtivus library-card
```

Install all three files in one command. With only the last one, npm would look for the others in its public registry.

## Phrases

```
$ passtivus

  Serenity now, breaches never.

festivus is all too real 49@
  — George, "The Strike" (S09E10)

  █████ ▌░░░░ ░░░░░ ░░░░░ ░░░░░  22 bits · Shrinkage (weak)

  Good for everyday logins.
  That's against someone who knows it's from the show. Others face more work.

  For a password manager or disk encryption, use: passtivus big-salad
```

That line is from the show, like every one that `passtivus` gives you. It's the only one that this page and the README quote.

| Command | What you get |
|---|---|
| `passtivus` | A 5-word line, 2 random digits and a symbol: 22 bits |
| `passtivus --place random` | The digits and the symbol land between the words: 29 bits |
| `passtivus --lines 2 --place random` | Two lines: 43 bits |
| `passtivus --length 4-6` | A line of 4 to 6 words |
| `passtivus --bits 40` | Whatever it takes to reach 40 bits |
| `passtivus --famous --place random` | A line that everyone knows, attackers included |
| `passtivus regift` | A phrase, regifted |

## Words

| Command | What you get |
|---|---|
| `passtivus big-salad` | 6 random words, such as `location-surround-aluminum-nectarine-thumb-nightclub`: 72 bits |
| `passtivus big-salad --canon 3` | The first 3 words come from a hand-picked list with more of the show in it |
| `passtivus big-salad --bits 80` | As few words as reach 80 bits |
| `passtivus big-salad --words 6 --digits 2 --symbols 1` | 6 words, then 2 random digits and a symbol |
| `passtivus big-salad --close-talker` | `EveryWordCapitalized`, with nothing in between |
| `passtivus big-salad --no-double-dip` | No word comes up twice |

## Both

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

## The names

Most commands, and some options, have a name from the show and a plain one. Both do the same.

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
| `passtivus festivus` | | A pole |

| Option | Plain name | What it does |
|---|---|---|
| `--close-talker` | `--sep ""` | Nothing between the words, and every one capitalized |
| `--low-talker` | `--lowercase` | No capitals at all |
| `--no-double-dip` | `--no-repeats` | No word comes up twice |
| `--yada` | `--mask` | Shows a masked version, with `--copy` or `--interactive` |
| `--feats-of-strength` | `--explain` | Shows what each part adds to the strength |
| `--out-there` | `--breach-check` | Looks it up in known breaches, online |
| `--no-tinsel` | | No color, graphics, banner or jokes |

## Learning it by heart

`passtivus understudy` asks for a passphrase without showing it, then has you type it from memory five times over about two minutes. Nothing is stored.

## Your own words and settings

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

## Checking a password

`passtivus airing` (as in "of grievances") asks for a password without showing it, estimates how strong it is and lists what's wrong with it. It knows a line from the show when it sees one. You can also pipe one in: `pbpaste | passtivus airing`. Nothing is stored or sent anywhere, unless you add `--out-there`.

## Has it leaked?

`passtivus airing --out-there` also looks the password up in [Have I Been Pwned](https://haveibeenpwned.com/Passwords)'s list of two billion leaked ones. With `passtivus` and `passtivus big-salad` it looks up what they made, and with `--interactive` you press `o` for that.

Only the first 5 characters of the password's SHA-1 hash are sent, never the password. They still give something away: whoever sees them can rule out all but one in a million guesses, which is 20 bits. A default phrase has 22, so that leaves about 2 against anyone with access to the service's logs. So it makes the most sense for passwords you already have, and for strong ones such as those from `passtivus big-salad`. What Passtivus makes is very unlikely to have leaked. Unless it has, the result says what the lookup gave away; with `--json`, `bitsAfterLookup` is the strength that's left.

The only other thing that goes online is `passtivus library-card`, when it gets the lines. It sends nothing about you or your passwords, but GitHub sees that someone at your address downloaded the transcripts. [Install](#install) says how to do without.

## Good to know

- **Piped output is passphrases only,** one per line. The strength, the credits, the banner and the jokes are for people at a terminal.
- **Below 20 bits, Passtivus refuses** (exit code 2), unless you add `--force`. It also refuses a line with nothing random added: that's a quote, not a password.
- **`--copy` clears the clipboard after 30 seconds,** unless you've copied something else by then. A clipboard manager may still remember it. On Linux it needs `xclip`, `xsel` or `wl-clipboard`.
- **`--no-tinsel`** turns off the color, the graphics, the banner and the jokes. It also suits screen readers, which may read out every block of the strength meter. `NO_COLOR=1` turns off only the color.

## Where things are kept

| | macOS and Linux | Windows |
|---|---|---|
| The lines | `~/.local/share/passtivus`, or `$XDG_DATA_HOME/passtivus` | `%LOCALAPPDATA%\passtivus` |
| Your settings and word list | `~/.config/passtivus`, or `$XDG_CONFIG_HOME/passtivus` | `%APPDATA%\passtivus` |

Passwords and passphrases aren't kept anywhere.

To remove Passtivus, uninstall it, then delete those folders:

```bash
npm uninstall --global passtivus @passtivus/core @passtivus/estimate
```
