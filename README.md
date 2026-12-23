<p align="center">
  <img src="docs/images/hero.svg" width="760" alt="A terminal showing the Passtivus wordmark, with a Festivus pole for the letter I, and a made-up passphrase: nobody irons a wetsuit twice 49@, worth 22 bits">
</p>

<p align="center">
  <b>A passphrase generator about nothing.</b><br>
  <a href="#send-for-it">Send for it</a> · <a href="#three-weights">Three weights</a> · <a href="#alterations">Alterations</a> · <a href="#also-in-the-catalog">Also in the catalog</a> · <a href="#no-tinsel">How safe is it?</a>
</p>

<p align="center"><i>This page is narrated by a man with a catalog. He was asked for one paragraph.</i></p>

## The password I left in Lisbon

Tangier. A small hotel, its shutters closed against the noon heat. The clerk turns the ledger toward me and asks for my password.

I'd had one. A good one. `x7$Qm!2vLp`. It was written on a slip of yellow paper, and the yellow paper was in Lisbon.

Across the lobby, a stranger was reciting something he'd heard on television thirty years before. Every word of it. The pauses, too. This was a man who could not have told you his own room number.

I bought him a mint tea. I took notes.

**Passphrases for the rest of us.**

## The Line

```
$ passtivus

nobody irons a wetsuit twice 49@
  — Nobody, "The Wetsuit" (S99E01)
```

A real line from the show, word for word. Beneath it, on a small card, who said it and in which episode. Then two digits and a symbol, drawn at random. Don't remove them. Without them it's only a quotation, and anyone can own a quotation.

You'll read it once. You'll laugh, somewhere laughing isn't done. Eleven days later, on a night train, it will still be with you.

*(The one above is made up, so that this page gives none away. The real ones are real. There are 32,742.)*

## Send for it

> **Not on npm yet.** Until it is, the name `passtivus` there isn't ours, so don't install it from there. [The manual](docs/manual.md#from-a-clone) has how to install it from a clone of this repository.

```bash
npm install --global passtivus && passtivus library-card
```

One line, two errands. First, it arrives. Then it goes to the library, alone, and comes back with the lines from the show under its arm. It never has to go again.

Requires [Node.js](https://nodejs.org) 24 or later. If you prefer to travel without luggage:

```bash
npx passtivus library-card
npx passtivus
```

Turn up without your library card, and it will tell you so. Discreetly.

```
$ passtivus

passtivus: the lines from the show aren't here yet.
To get them: passtivus library-card
Random words don't need them: passtivus big-salad
```

## Three weights

| | Made for | You type | Strength |
|---|---|---|---|
| **The Everyday** | Shopping, streaming, a forum about pretzels. Unlined | `passtivus` | 22 bits |
| **The Two-Line** | Your email, your bank. Holds its shape in a crosswind | `passtivus --lines 2 --place random` | 43 bits |
| **The Big Salad** | Your password manager, your whole disk. Six random words, built for weather | `passtivus big-salad` | 72 bits |

A Big Salad, as served: `location-surround-aluminum-nectarine-thumb-nightclub`. I have been to that nightclub. We won't discuss it.

## Alterations

Some sites won't admit a space. We keep a tailor.

| You type | What's altered |
|---|---|
| `passtivus --close-talker` | Nothing between the words, and every one capitalized: `NobodyIronsAWetsuitTwice49@`. It stands closer than you'd like, and it's just as strong |
| `passtivus --low-talker` | No capitals. Not one. Lean in, but be careful what you agree to |
| `passtivus big-salad --no-double-dip` | No word comes up twice. There are other people at this party |

## Also in the catalog

| You type | What arrives |
|---|---|
| `passtivus -i` | One at a time, held up to the light. The space bar brings another. Enter, and it's yours |
| `passtivus --character Kramer` | Only Kramer's lines. An unusual cut. `passtivus bookman` lists who else there is |
| `passtivus --copy --yada` | For crowded cafés. It goes to the clipboard, unseen, and 30 seconds later it was never there |
| `passtivus understudy` | You type your passphrase from memory, five times, in the dark. By the fifth, you own it |
| `passtivus airing` | Hand over an old password. Receive an honest appraisal. Sit down first |
| `passtivus airing --out-there` | Learn whether your password has been seen abroad |
| `passtivus --feats-of-strength` | The garment, turned inside out: what each part adds to the strength |
| `passtivus regift` | The same fine line, except that the card admits it's a regift |
| `passtivus vandelay words.txt` | The importer. Brings in a word list of your own, or your settings. Without a file, it's the exporter |
| `passtivus festivus` | A pole. Aluminum. Nothing more need be said |

Most have a plain name as well, for customs forms: `airing` is also `check`, and `--low-talker` is also `--lowercase`. They're all in `passtivus --help`, and in [the manual](docs/manual.md).

## No tinsel

*He has left for the airport. This part is just the facts.*

- **The strength is guaranteed, not guessed.** It's measured against someone who knows that you use Passtivus and has every line. Anyone else has more work to do. A weak passphrase is called weak, and below 20 bits Passtivus refuses.
- **Every choice is random,** and comes from your system's cryptographic source.
- **It goes online for two things only,** and only when you ask. `library-card` downloads the lines, and `--out-there` sends the first 5 characters of a password's SHA-1 hash to [Have I Been Pwned](https://haveibeenpwned.com/Passwords). Your passwords never leave your computer.
- **Passwords and passphrases are never stored or logged,** and never read from the command line, where your shell would save them.
- **You can turn off the jokes,** the color and the graphics: `--no-tinsel`.

[PLAN.md](PLAN.md) has the full security model. Found a hole in it? [SECURITY.md](SECURITY.md) says how to tell us privately. For anything else you'd like to change, there's [CONTRIBUTING.md](CONTRIBUTING.md).

## The fine print

Passtivus is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*. The show's name is used only to describe where the lines come from. The lines aren't part of this package: `library-card` builds them on your computer from fan-made transcripts.

The code is under the [MIT license](LICENSE).

*Lengths: 2 to 12 words. Color: yes.*
