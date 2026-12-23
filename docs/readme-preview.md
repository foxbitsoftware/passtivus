<p align="center">
  <img src="images/hero.svg" width="760" alt="A terminal showing the Passtivus wordmark, with a Festivus pole for the letter I, and a made-up passphrase: nobody irons a wetsuit twice 49@, worth 22 bits">
</p>

<p align="center">
  <b>A passphrase generator about nothing.</b><br>
  <a href="#get-it">Get it</a> · <a href="#pick-your-passphrase">Pick your passphrase</a> · <a href="#what-else-it-does">What else it does</a> · <a href="#no-tinsel">How safe is it?</a>
</p>

<p align="center"><i>This page is narrated by a man who invented his own holiday. We asked him to keep his voice down.</i></p>

## I have seen your passwords

They disappoint me.

One of them is your dog. One of them is your dog WITH A 1 ON IT. And then there's the good one, the one the computer made for you: `x7$Qm!2vLp`. You don't know that one. Nobody knows that one! It's on a sticky note. You are being protected by A STICKY NOTE!

So one day I'm making a new password. They want a capital. I give them a capital. They want a number. I give them a number. They want a symbol! And I'm standing there, holding a semicolon, and it comes to me: nobody remembers a password. You know what people remember? Something somebody said on television thirty years ago!

And that's how you get a passphrase **for the rest of us.**

## Here's what you get

```
$ passtivus

nobody irons a wetsuit twice 49@
  — Nobody, "The Wetsuit" (S99E01)
```

That's a line from the show. Word for word! With who said it, and in which episode. Then two numbers and a symbol, picked at random, so it isn't just a quote. A quote is not a password. I'll fight you on that.

You read it once, you laugh, it's in there. You couldn't get it out if you wanted to.

*(I made that one up, so this page doesn't give any away. The real ones are real. There are 32,742 of them!)*

## Get it

```bash
npm install --global passtivus && passtivus library-card
```

One line, two jobs. The first half installs it. The second half gets it a library card: it goes out, it picks up the lines from the show, it comes home, and it STAYS home. You do that once.

You need [Node.js](https://nodejs.org) 24 or later. You don't want to install anything? Fine. Be like that:

```bash
npx passtivus library-card
npx passtivus
```

No library card, no lines. It'll tell you so, right to your face:

```
$ passtivus

passtivus: the lines from the show aren't here yet. Get them once, with:

  passtivus library-card

Or take random words, which don't need them: passtivus big-salad
```

## Pick your passphrase

Not every door needs the same lock. I had a guy tell me it does. I don't talk to that guy.

| It's for… | You type | Strength |
|---|---|---|
| **The everyday stuff.** Shopping, streaming, the pretzel forum | `passtivus` | 22 bits |
| **The things you'd miss.** Your email, your bank | `passtivus --lines 2 --place random` | 43 bits |
| **The big one.** Your password manager, your whole disk | `passtivus big-salad` | 72 bits |

The Big Salad is random words from the show, tossed: `location-surround-aluminum-nectarine-thumb-nightclub`. ALUMINUM! You can't teach that.

## What else it does

| You type | What happens |
|---|---|
| `passtivus -i` | It shows you one. You don't like it? Space bar. Another one! All day, if you want |
| `passtivus --character Kramer` | Only the tall one's lines. You can have the bald one too, or the mailman |
| `passtivus --copy --yada` | Somebody's reading over your shoulder? They get NOTHING. It goes to the clipboard, and 30 seconds later it's gone |
| `passtivus understudy` | You type your passphrase from memory, five times, until you know your lines |
| `passtivus airing` | You give it a password. It tells you all the ways that password has let you down |
| `passtivus airing --out-there` | It finds out if your password has been running around with other people |
| `passtivus --feats-of-strength` | It shows its math. You'll want to sit down |
| `passtivus festivus` | You'll see |

Every one of them has a regular name too, for regular people: `airing` is also `check`, and `big-salad` is also `words`. It's all in `passtivus --help`, and in [the manual](manual.md).

## No tinsel

*He's gone to lie down. This part is just the facts.*

- **The strength is guaranteed, not guessed.** It's measured against someone who knows that you use Passtivus and has every line. Anyone else has more work to do. A weak passphrase is called weak, and below 20 bits Passtivus refuses.
- **Every choice is random,** and comes from your system's cryptographic source.
- **It goes online for two things only,** and only when you ask. `library-card` downloads the lines, and `--out-there` sends the first 5 characters of a password's SHA-1 hash to [Have I Been Pwned](https://haveibeenpwned.com/Passwords). Your passwords never leave your computer.
- **Passwords and passphrases are never stored or logged,** and never read from the command line, where your shell would save them.
- **You can turn off the jokes,** the color and the graphics: `--no-tinsel`.

[PLAN.md](../PLAN.md) has the full security model. Found a hole in it? [SECURITY.md](../SECURITY.md) says how to tell us privately.

## The fine print

Passtivus is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*. The show's name is used only to describe where the lines come from. The lines aren't part of this package: `library-card` builds them on your computer from fan-made transcripts.

The code is under the [MIT license](../LICENSE).

*That's it. That's the page. Go change your passwords!*
