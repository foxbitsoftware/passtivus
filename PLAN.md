# Passtivus: Project Plan

> **Passphrases for the rest of us!**
> *A passphrase generator about nothing.*

## 1. Concept

Passtivus generates memorable passphrases from Seinfeld. It has two styles:

- **Phrases (the headline feature).** A real line from the show, word for word, with random digits and symbols mixed in. A credit line shows who said it and in which episode, so it sticks. One line by default, two on request.
- **Words.** Diceware-style random words drawn from Seinfeld vocabulary. This style gives the most strength per word, for passwords that guard everything else.

It starts as a CLI and grows into a web app. Both use the same core library. The repo is private for now, and built so that going public later is easy (§11).

**The rule we don't break:** the jokes are decoration, and the numbers are honest. Every random choice comes from a cryptographically secure RNG. Every result shows the strength we can guarantee: how it holds up against someone who knows it came from Seinfeld (§5).

---

## 2. Decisions so far

| Topic | Decision |
|---|---|
| Name | **Passtivus** |
| Taglines | "Passphrases for the rest of us!" · "A passphrase generator about nothing." |
| Stack | Node.js + TypeScript, npm workspaces monorepo |
| Styles | **Phrases**: real lines, verbatim, plus random digits/symbols and a credit line. **Words**: random words. |
| Phrase default | One 5-word line, plus 2 digits and 1 symbol at the end; `--lines 2` for two lines |
| Word swaps | Backlog (§12) |
| Strength display | The guaranteed (targeted) number, a tier and a "good for" line. No untargeted number: the spike showed that off-the-shelf estimators badly overrate real sentences (§5). |
| Line filters | Famous lines and generic lines (every word among the 1,000 most common English words) are left out of the default pool |
| Famous lines in git | As pointers into the transcripts, not as text, so the repository holds no dialogue (§7) |
| Words default | ≥ 70 bits: 6 words from the script wordlist, which is exactly 72. `--canon <n>` takes some from the canon list. |
| Transcript source | **The Seinfeld Chronicles** (§7), downloaded and measured; see [docs/corpus-spike.md](docs/corpus-spike.md) |
| Copyright | The public version ships no lines, except for one as the README's example and the short catchphrases in the easter eggs (§10). Each person fetches them once, with `passtivus library-card`, and they're built on their own computer (§11). |
| Repo | Public since December 23, 2026. Commits use the GitHub no-reply address (already set for this repo). |
| License | MIT |
| README | Told by "a man with a catalog", in the style of the show's Peterman; security in plain words (§11) |
| First release | Words style, which works without the transcripts: both of its word lists are in git |

---

## 3. Name & taglines

### Name: keep **Passtivus**

- It reads instantly as *Festivus* + *pass*, so the joke lands in one word.
- It's unique, so people can search for it, and the npm name is free (checked on December 23, 2026).
- It leaves the "Seinfeld" trademark out of the product name.

Alternatives considered:

| Name | Why it's fun | Better used as… |
|---|---|---|
| **Bosco** | George's ATM PIN in *The Secret Code*, the show's own password episode | The `check` easter egg |
| **Regift** | Passing off someone else's line as your own | The phrase command |
| **Spongeworthy** | "Is this passphrase spongeworthy?" | A strength tier |
| **Vandelay** | Importer/exporter | The import/export command |
| **Yada Yada** | Iconic | The masked-display flag |

### Taglines

- **Primary:** "Passphrases for the rest of us!"
- **Subtitle (npm/README description):** "A passphrase generator about nothing."
- **Rotating banner lines:**
  - "Serenity now, breaches never."
  - "Not that there's anything wrong with your old password. (There is.)"
  - "Yada yada yada… you're secure."
  - "Strong enough for the Feats of Strength."
  - "Giddy-up."
- **Reserved for refusals:** "No passphrase for you!"

---

## 4. Tech stack

**Recommendation: Node.js + TypeScript.** Node 26 LTS is already installed.

- **The web app comes almost free.** Web Crypto (`globalThis.crypto.getRandomValues`) works the same in Node and in browsers. The core generator can therefore be isomorphic: the CLI and the website run the same code.
- **Easy distribution.** Once public, `npx passtivus` needs no install.
- **A binary is still possible later.** Node SEA (single executable apps) or `bun build --compile` can produce one for Homebrew.

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | |
| Runtime | Node ≥ 24 LTS | `engines` field |
| Repo layout | npm workspaces | `core` / `cli` / `web` (later) |
| Arg parsing | `node:util` `parseArgs` | built-in |
| Terminal color | `node:util` `styleText` | built-in, respects `NO_COLOR`; the graphics are our own (§9) |
| Tests | Vitest | the web app can reuse it |
| Lint + format | Biome | one tool instead of ESLint + Prettier |
| Build | `tsc` (TypeScript 7) | project references; tests import sources directly |
| Install safety | `.npmrc` | dependency install scripts off, exact versions; CI runs `npm audit signatures`; Dependabot waits 7 days before proposing a new release |
| CI | GitHub Actions | lint, typecheck, test, pool integrity, browser bundle check, tarball install check, secret scan |
| Web (Phase 7) | Vite + Svelte or React, static hosting | decide later |

**Dependency budget.** This is a security tool, so dependencies are kept to a minimum:
- `core` has **zero** runtime dependencies.
- `cli` may add one dependency for the clipboard, or shell out to `pbcopy`/`xclip`/`clip`.
- A strength estimator (zxcvbn-ts) powers `check` only. It lives outside `core` and is loaded only when needed.

---

## 5. Security model

This section comes before the features because every feature has to respect it.

### Two kinds of attacker

**Untargeted: the common case.** A site you use gets breached, and someone cracks the whole password database offline. They don't know you, or that Seinfeld is involved. They don't need to: they run every big list they have.
- Public cracking lists already include famous quotes, movie lines, meme names, song lyrics and Wikipedia titles. For example, [passphrase-wordlist](https://github.com/initstring/passphrase-wordlist) has over 20 million phrases.
- Those lists come with rules that add capitals, separators and trailing numbers or symbols (`taketheredpill2020!`).
- So **famous Seinfeld lines are effectively already in those lists**, and so are the tweaks people usually make by hand.
- An obscure line probably isn't in those lists. Still, a real sentence is much more predictable than random words, because cracking tools model how English is normally written.

**Targeted: someone who knows Seinfeld is involved.**
- They know you're a fan (or that you built a Seinfeld password app).
- Or Passtivus is public, so "it's a line from the show" is a known pattern.
- Either way, the whole show is only ~55,000 lines. Trying every line with every digit and symbol combination is quick.

The principle behind this (Kerckhoffs's): security mustn't depend on the method staying secret, because once a tool is public, it isn't.

### What we show

- **One number: targeted (guaranteed).** It is computed exactly from pool sizes, assuming the attacker knows Passtivus and has the transcripts. Tiers are based on it.
- **No untargeted number.** The spike ([docs/corpus-spike.md](docs/corpus-spike.md)) tried zxcvbn-ts, and it rated a famous meme line plus "47!" at 103 bits.
  - Estimators treat words as independent and can't see sentences, so their numbers for real lines are badly inflated.
  - Instead, phrase output says in words that generic attackers face more work than the number shows, by an amount nobody can measure reliably.
  - A real estimate, from a language model of general English, is in the backlog.

**What the numbers mean** (average time to crack, rough):

| Bits | Fast hash, 10¹² guesses/s (GPU rig vs. MD5) | Slow hash, 10⁵ guesses/s (GPU rig vs. bcrypt) |
|---|---|---|
| 20 | instant | ~5 seconds |
| 30 | instant | ~1.5 hours |
| 40 | under a second | ~2 months |
| 50 | ~10 minutes | ~180 years |
| 60 | ~1 week | ~180,000 years |
| 70 | ~19 years | ~190 million years |
| 80 | ~19,000 years | ~190 billion years |

Online guessing against a live login (with lockouts and rate limits) is far slower than all of these.

### Which passwords phrases are good for

| Good for | Not enough for (use `--lines 2`, `--place random`, or `passtivus big-salad`) |
|---|---|
| Everyday site logins, unique per site | A password manager's master password |
| Accounts with lockouts or 2FA | Disk encryption, encrypted backups and archives |
| Wi-Fi, shared low-stakes accounts, things you type often | Anything an attacker can test offline at full speed |

Phrase-mode output says this in one line, so nobody has to read the docs to find out.

### Rules

1. **CSPRNG only.** Randomness comes from `crypto.getRandomValues`, with rejection sampling so every index is equally likely. No `Math.random`, no modulo bias.
2. **Uniform picks only.** Every pick is uniform over its pool: each distinct line is equally likely, and so is each digit and symbol. Modes change *which* pool is used, never the odds inside a pool.
3. **Never filter or reroll output at generation time.** Unwanted lines (offensive, famous, too generic) are removed when the pools are built. Easter eggs may *react* to an output but never change it.
   - The one exception is `--no-double-dip` in words mode. It is a defined rule (drawing without replacement) with its own exact math.
4. **Word boundaries must survive.** Without separators, "pen" + "dant" and "pendant" produce the same string.
   - Output without a separator always capitalizes each word.
   - All lowercase *and* no separator is refused unless `--force` is given. The strength then allows for the ambiguity: it assumes that every result can be read in as many ways as the worst one.
   - Separators and symbol sets can't contain letters, so the words always stand out. Different picks therefore always give different strings, which is what makes the count exact.
5. **Secrets never go on the command line.** `airing` reads from a hidden prompt or a pipe, and `understudy` from a hidden prompt, never from arguments, which end up in shell history and in `ps`. The helper that clears the clipboard gets the passphrase through stdin too.
6. **No telemetry, no logs, and no network** unless someone types `--out-there`, which looks a password up in known breaches, or `library-card`, which gets the lines from the show. See "Going online" below. Neither can be saved as a setting, so every time is asked for.
7. **A bare line is a quote, not a password.** Phrase output always includes at least one random digit or symbol; a bare line needs `--force`.
8. **Only generated changes count.** Digits, symbols and capitals add strength only when Passtivus picks them at random. Adding "1!" yourself adds about nothing, because cracking rules try that first.

### How phrase strength is counted (targeted)

| Part | ≈ Bits | Notes |
|---|---|---|
| A 5-word line from the default pool | 12.1 | 4,504 distinct lines after every filter in §7 (measured) |
| A famous line (`--famous`, 256 lines) | 8 | Also in public quote lists, so it is just as weak against a generic attacker |
| Each random digit | +3.3 | 1 of 10 |
| Each random symbol | +3.3 | 1 of ~10 easy-to-type symbols (`--symbol-set` changes the set) |
| `--place random` instead of at the end | about +7.4 for the default 2 digits and 1 symbol | 168 distinct layouts around a 5-word line. Fewer than 6 spots × 3 extras suggests, because layouts that look the same count once. |
| Each random capitalized word (`--caps`) | about +2.3 for one word | 1 of 5 words |
| A second line (`--lines 2`) | +12.1 | |
| A wider length range (`--length 4-6`) | about +1.5 | 13,008 lines |

Longer lines are *not* stronger: the show has fewer of them, so a 10-word line comes from a smaller pool (10.9 bits) than a 5-word line.

**Worked examples** (5-word lines, from the pools as built, rounded down):

| Recipe | Bits | Tier |
|---|---|---|
| Bare line, no extras | 12 | Refused |
| **Default:** one line + 2 digits + 1 symbol at the end | 22 | Shrinkage |
| One line, extras at random spots | 29 | Shrinkage |
| Two lines, extras at the end | 34 | Shrinkage |
| Two lines, extras at random spots | 43 | Yada yada |
| Famous line + extras | 17 | Refused (`--force` to allow) |
| **Words mode default:** 6 words from the script wordlist | 72 | Spongeworthy |
| Words mode, 8 canon words (`--canon 8`) | 72 | Spongeworthy |

**Rules that keep the counting exact**
- **Canon words keep fixed places.** `--canon <n>` always fills the first n places. The two word lists share 443 words, so if canon words could land anywhere, some passphrases would come up more often than others.
- **Look-alikes count once.** Random spots are picked uniformly among the layouts that look different, not separately for each digit and symbol.
- **Duplicates count once.** A line said many times ("what are you doing here") counts once, so the pool isn't inflated.
- **The floor, not the average.** When settings allow several lengths, the reported number is the worst case: the strength of the result that's easiest to guess.
- **Lines that run together count once.** With several lengths, "one two" + "three" reads the same as "one" + "two three", so an attacker gets both with one guess. `--lines 2 --length 4-6` loses up to 1.6 bits to this, and `--feats-of-strength` lists it. It can't happen when every line has the same length, or when no line starts with another whole line, as with the famous ones.
- **Picking your favorite costs bits.** Choosing the best of N results costs up to log₂ N bits; `--feats-of-strength` and the interactive mode say so.

### Tiers

Tiers are based on the targeted number. The number is always shown next to the tier, rounded down. The plain name follows the show name, as in "Spongeworthy (strong)", so nobody has to know the show to read it. With `--no-tinsel` only the plain name is left: weak, fair, strong or very strong.

| Bits | Tier |
|---|---|
| < 20 | Refused: *"No passphrase for you!"* (exit code 2; `--force` overrides with a warning) |
| 20–39 | **Shrinkage** |
| 40–59 | **Yada yada** |
| 60–79 | **Spongeworthy** |
| ≥ 80 | **Master of your domain** |

`--bits <n>` works in both modes. Phrase mode reaches the target by moving extras to random spots, then adding up to 2 digits and a symbol, then adding a line (8 at most). It only changes what the other options leave open.

### Going online: `--out-there` and `library-card`

**`library-card`** downloads the two transcript files from GitHub, once (§11). It sends nothing about any password, and the request doesn't mention Passtivus. GitHub still sees that someone at that address got the transcripts. `library-card <folder>` does without.

A download that stalls or gets cut off is tried once more, on a new connection: after 10 seconds of silence the first time, and 20 the second. The first try uses `fetch`, which goes through a proxy if `NODE_USE_ENV_PROXY` says so (`node:https` only does since Node 24.5). The second uses `node:https` and keeps no connection open, because on Node 26 `fetch` goes on using the one that stalled.

Whoever could swap the lines could make phrases easy to guess. So the hashes of both files, and of every file made from them, ship with Passtivus:
- Nothing is saved unless everything matches.
- Each file is checked again whenever it's read. One that was changed counts as damaged, and isn't used.

**`--out-there`** is about passwords, so there's more to say. `passtivus airing --out-there` looks up a password in [Pwned Passwords](https://haveibeenpwned.com/Passwords), Have I Been Pwned's list of leaked ones. `regift` and `big-salad` take it too, and flag a result that has leaked.

**What's sent.** The first 5 characters of the password's SHA-1 hash, to `api.pwnedpasswords.com`, over HTTPS. The answer has every leaked hash that starts with those (about 2,000), and the match happens here. The password and the rest of its hash are never sent. Filler in the answer (`Add-Padding`) keeps its size from telling an eavesdropper which part of the list it is; it has a count of 0. (The API's page says padded answers have 800 to 1,000 lines. They really have about 2,100.)

**What that costs.** Those 5 characters are 20 bits. Whoever sees them (the service, or anyone with its logs) and guesses that Passtivus made the password can drop all but one in a million candidates:

| Made with | Worth | To someone who saw the request |
|---|---|---|
| The default phrase | 22 bits | about 2 bits |
| `--lines 2 --place random` | 43 bits | about 23 bits |
| `big-salad` | 72 bits | about 52 bits |

- That's why it's off unless asked for, and why every result says what the lookup cost, unless it has leaked: then nobody should use it anyway. `--json` always has what's left as `bitsAfterLookup`.
- In interactive mode, what a lookup found stays next to that passphrase, and is printed again if it's kept. If the lookup failed or was cancelled, the 5 characters may have been sent all the same, so it says that.
- It's also why the request doesn't say that it comes from Passtivus: that would tell them what to try. The API doesn't require it to, and only recommends it.
- It helps most with passwords that people bring to `airing`. Something generated with random digits and a symbol is very unlikely to have leaked.

**What it changes**
- **It flags, and never rerolls** (Rule 3). The strength shown for a generated result stays the recipe's.
- **A leaked password is worth 31 bits at most** in `airing`, however random it looks: the list has about 2.04 billion entries (2^30.9; measured in December 2026 from 8 of its 2^20 parts), and attackers go through all of it.
- **"Not in it" is no praise.** The report says that it doesn't make a password strong.
- **If the lookup fails, so does the command** (exit code 1), before it prints anything. An answer in any other format counts as a failure, such as the sign-in page of a hotel's Wi-Fi. Otherwise it could pass for "not found". For the same reason, `airing` refuses a piped password that isn't in UTF-8: it would look up some other text.
- **While it waits, it says so.** Keys do nothing meanwhile in interactive mode and `airing`, so a password that's typed again doesn't show up on the screen. Ctrl+C calls it off. When one of several lookups fails, the others are stopped.

### `check` is an estimate, not a measurement

We can't know how someone else's password was made, so we can't compute its true entropy. `check` therefore:
- labels the result as an *estimate*, and leans low: it reads the password in several ways and goes by the weakest
- starts from zxcvbn-ts instead of homemade scoring, then lowers that where the spike showed it overrates:
  - **Lines from the show** (famous ones and every pool) are worth one pick from their pool, however they're joined, capitalized or disguised ("s0up").
  - **Sentences** are worth 24 bits for every ten words. Any sentence might be a quote, and public cracking lists have over 20 million phrases.
  - **Random words** are worth one pick from a word list each: 12 bits for a script word, 9 for a canon word, 12.9 (a diceware list) for the rest. If all of them are on one character's list, or on a list of your own, they're worth picks from that. Run together in lowercase, they lose a little for every word that could end elsewhere.
  - **Separators** are worth nothing. It works out what they are from what most gaps between the words have in common, digits included.
- lists concrete "grievances", such as: it's short, it's a common password, it has a famous line in it, it repeats itself
- never repeats the password, since it was typed where nobody could see it
- says what a random-looking password is worth if a generator made it, because zxcvbn rates those low. Not for a line or a sentence, though: that number would drown out the real one.

Measured against the generator: of the 32,742 lines, all are recognized but five of three letters, which count as letters. In 330,000 samples over 660 recipes, with all kinds of separators, no estimate came out above the real strength. Two known exceptions:
- **2-word lines with a two-symbol separator and extras at random spots:** about 1 in 7,500 comes out up to 7 bits too high.
- **Lines picked with `--character`:** they look like any other line, so they're rated as one. `check` can't know that someone chose from Kramer's 1,804 lines and not from all of them.

It can come out below, because `check` can't tell that spots, capitals and digits were picked at random.

### Other safeguards

- **Clipboard:** the passphrase reaches the system's clipboard tool through stdin, never as an argument. A small helper process clears it after 30 s, but only if it's still the same: anything copied since then stays. The helper answers once it has the job; if it doesn't, `--copy` says that the passphrase stays. Copying again in interactive mode starts the 30 s over. Clipboard managers may still keep a history. Tried by hand on macOS only so far; Windows and Linux use their own tools' documented commands.
- **Terminal history:** `--interactive` runs on the terminal's second screen, which has no scrollback, so passphrases that weren't kept don't stay behind.
- **Saved settings:** `vandelay` refuses `--force`, so a settings file can't lower the 20-bit floor. The strength shown is always that of the settings actually used.
- **Web app:**
  - Generation runs entirely in the browser.
  - Strict CSP, no third-party scripts, no analytics on the generator.
  - Passphrases never go into URLs.

---

## 6. Architecture

```
passtivus/
├── packages/
│   ├── core/                  # isomorphic, zero-dependency library
│   │   └── src/
│   │       ├── random.ts      # unbiased CSPRNG index selection
│   │       ├── extras.ts      # digits, symbols, capitals; joins everything into one string
│   │       ├── words/         # words mode, the word pool type, the canon list and the script wordlist
│   │       ├── phrase/        # phrase mode, the line pool type and reading line files
│   │       ├── entropy.ts     # targeted math, floors, explanations
│   │       └── eggs/          # easter-egg registry (pure functions)
│   ├── estimate/              # check: zxcvbn-ts plus line, word and sentence detection, lazy-loaded
│   ├── cli/                   # args, output, clipboard, check, rehearse, interactive mode, settings
│   │   └── src/library/       # library-card: transcripts → lines
│   │       ├── config/        # hand-made lists: famous lines (as pointers), blocklists, name fixes
│   │       └── pools.lock.json  # the size and hash of every pool
│   └── web/                   # Phase 7: static site built on core
├── tools/
│   ├── checks/                # browser bundle check, tarball install check
│   ├── docs/, release/        # tests for the docs, and whether a version can be released
│   ├── guards/, hooks/        # leak guard and git hooks
│   └── corpus-builder/        # the word lists that core ships, and the lock file
│       └── config/            # hand-made lists that only the word lists need
├── docs/                      # the manual, and the corpus spike's report
├── corpus/                    # gitignored: raw transcripts, and lines to look at
└── PLAN.md
```

**Boundaries**
- `core` never imports `node:*`. A lint rule enforces this, and a CI step bundles `core` for the browser, which fails if anything slips through.
- The RNG and the clock are injected:
  - Tests can be deterministic, and date-based eggs can be tested.
  - The CLI and the web app **never** expose a seed.
- **CLI output:**
  - When stdout isn't a TTY (piped), it prints only passphrases. Errors, the `--force` warning, and what `--feats-of-strength` and `--out-there` were asked for still go to stderr.
  - Strength, credits, banners and jokes go to stderr. `--no-tinsel` turns off color, graphics, banner and jokes; `NO_COLOR` turns off only color, as is usual.
  - Exit codes are meaningful: `0` OK, `1` error (bad options, no clipboard to copy to, or a lookup that failed), `2` refused.

**Why line pools stay out of git:**
- They're about 37% of the show's dialogue, and there's no license for that (§11). The same goes for the packages. So `library-card` builds the lines on each user's computer.
- The code and lists that do it ship with the CLI, in `library/`. It imports nothing from outside that folder, so the corpus tools run it without a build, and the web app could use it too.
- CI has no transcripts, so it tests the builder on a small made-up corpus and checks the committed files against `pools.lock.json`.

### How lines are stored and loaded

**Processed once, not on every run**
- `passtivus library-card` reads the transcripts and writes the pools. The transcripts themselves aren't kept.
- The pools go to `~/.local/share/passtivus/lines-<edition>/` (or `$XDG_DATA_HOME`, or `%LOCALAPPDATA%` on Windows). That's outside the package, so they survive updates and work with `npx`.
- The edition is a hash of the lock file's part about lines. If a new version comes with other transcripts or cleaning rules, it finds no folder of its own, says that it needs newer lines, and `library-card` replaces the old ones.
- They're written to a draft folder that gets its real name at the end, so there are never only some of them. If something keeps it from being renamed, such as a virus scanner on Windows, it tries again for 5 seconds. Several `library-card`s can run at once: the first one to finish wins.
- Whoever can read a new folder there can read the lines. They're no secret, and computers with more than one user can share them with `$XDG_DATA_HOME`.

**Format**
- Plain JSON, one file per line length (`lines/5.json`, `lines/6.json`, …), plus `famous.json`.
- Small lookup tables for episodes and characters (`credits.json`).
- Each entry holds the normalized line, an episode index, a character index and a "said N times" count.
- Measured: 32,742 lines, 1.46 MB raw (0.51 MB gzip) in total. Building them takes 0.7 seconds; with the download it was 1.3.

**Runtime**
- The CLI loads only the files the settings need.
- The 5-word file holds 4,504 lines (173 KB raw, 58 KB gzip) and parses in milliseconds.
- `--character` narrows the loaded lines before the pick. That is a pool choice, so Rule 3 still holds.
- `check` loads every file and looks lines up by their letters alone. Loading zxcvbn's word lists and all the lines takes about 0.1 s.

**No database**
- Picking a uniformly random line needs only "how many lines of length N?" and "give me line i", which a plain array answers instantly.
- JSON works unchanged in the browser. The web app fetches the same files and caches them for offline use, whereas SQLite there would need a WASM build for no gain.
- Revisit if a feature ever needs real querying, such as full-text search across lines.

---

## 7. Sources & pools

### Recommended source: The Seinfeld Chronicles

[github.com/4m4n5/the-seinfeld-chronicles](https://github.com/4m4n5/the-seinfeld-chronicles) (also mirrored on Kaggle):
- `scripts.csv` (~4.5 MB): ~54,600 lines of dialogue, each tagged with character, episode and season. That's exactly what credit lines and character mode need.
- `episode_info.csv` (~14 KB): season, episode number, title, air date, writers and director, for the "who said it, which episode" credit.
- Covers every episode, scraped from the fan site seinology.com.
- Small, plain CSV, widely used, and easy to parse from Node.

**Quirks found by the spike** (details in [docs/corpus-spike.md](docs/corpus-spike.md)):
- S01E01 merges the pilot and "The Stakeout".
- 510 setting rows are split across columns.
- 16% of rows contain inline stage directions.
- Speaker names come in variants ("JERRY (TO GEORGE)").
- Ellipses leave fragments behind.

The builder fixes each one. All 173 episode IDs have dialogue.

**Alternatives** (not needed now):

| Source | When it would help |
|---|---|
| [yregelman/seinfeld-dialogue](https://huggingface.co/datasets/yregelman/seinfeld-dialogue) (Hugging Face) | Per-line scene and who is speaking to whom; useful later for richer credits |
| [Adam173/seinfeld-scripts](https://huggingface.co/datasets/Adam173/seinfeld-scripts) (Hugging Face) | 176 full episode scripts as raw text; needs more parsing |
| [PJMixers-Dev/IMSDb](https://huggingface.co/datasets/PJMixers-Dev/IMSDb/blob/main/Seinfeld.json) (Hugging Face) | A `Seinfeld.json` from IMSDb; a cross-check for wording |

### Pools

| Pool | Built from | In git? |
|---|---|---|
| **Canon words** (512, hand-curated) | Hand-written | Yes |
| **Script wordlist** (4,096 words) | Corpus, reviewed by hand | Yes (single words only) |
| **Character words** (11 lists, 210 to 1,921 words) | The script words that a character uses more than others do | Yes (single words only) |
| **Famous lines** (256, each with speaker and episode) | Hand-picked from the corpus | Pointers only, not the text |
| **Line pools**, by length, each line with its credit | Corpus | No: everyone builds them, with `library-card` |

### Canon words (no transcripts needed)

512 words, so each is worth exactly 9 bits (`packages/core/src/words/canon.ts`):
- **Names:** Newman, Puddy, Bania, Peterman, Steinbrenner, Vandelay, Kramerica
- **Things:** pretzels, pez, bosco, muffin, pendant, sponge
- **Coinages:** spongeworthy, festivus, giddyup, shrinkage, regifter, yada, manssiere, moops

It has more of the show in it than the script wordlist, but fewer words, so `--canon <n>` asks for it: 8 canon words reach 72 bits, where 6 script words do. No two words are a single typo or a plural apart. To change one, swap it for another, so the count stays at 512.

### Corpus builder pipeline

Steps 1 to 7 make the lines: that's `library-card`, and the first part of `npm run corpus:build`. Steps 8 and 9 make the word lists that core ships, so only `corpus:build` has them.

1. **Fetch** (`library-card`, or `npm run corpus:fetch` into `corpus/`): download the two CSVs from one pinned commit, and refuse them unless their hashes match.
2. **Clean:**
   - split S01E01 into the pilot and "The Stakeout"
   - drop setting rows (`[Setting, …]`)
   - normalize character names
   - strip stage directions in parentheses or brackets, including nested and unclosed ones
   - repair contractions with a garbled apostrophe ("I?m")
3. **Split into sentences.** Lines never cross a sentence boundary, so they read naturally.
   - An ellipsis counts as a pause, unless a new sentence clearly starts after it.
   - Sentences that are cut off or end on a dangling word ("i", "the", "and") are dropped.
4. **Normalize.** Lowercase, strip punctuation, remove apostrophes ("don't" → "dont"), so you never have to remember punctuation. `--caps` adds capitals on purpose.
5. **Bucket by word count** (2–12).
6. **Deduplicate** exact repeats. Each distinct line keeps its first credit and a "said N times" count.
7. **Filter lines:**
   - Remove famous lines (they have their own pool) and offensive content. Famous lines are matched as substrings, since some appear only inside longer sentences. Pieces of a famous line go too.
   - Remove lines with digits, typos, or words that are hard to retype ("uhh", "heh", "i i").
   - Remove generic lines: every word among the 1,000 most common English words, such as "what are you talking about". That's 44% of the remaining 5-word lines, and it costs 0.8 bits. The spike measured less (20%, 0.3 bits) because it missed contractions such as "whats".
8. **Build the script wordlist** for words mode:
   - The 4,096 words said in the most episodes, so each is worth exactly 12 bits. Canon words said on the show always go in.
   - 3–9 letters, ASCII.
   - No little words ("the"), names, homophones, or two forms of one word ("pretzel" and "pretzels").
   - Reviewed by hand; what doesn't belong is listed in `config/`.
9. **Pick each character's words:** the script words that they say more than their share of. Someone with 13% of the dialogue gets the words they say more than 13% of the time. Only the 11 characters with at least 200 of them get a list: Jerry (1,921), George, Kramer, Elaine, Newman, Frank, Morty, Peterman, Steinbrenner, Helen and Estelle (210).
10. **Emit** (`npm run corpus:build`): write the pools, and compare their hashes with `pools.lock.json`. A different result is an error unless `--update` accepts it. CI checks the committed wordlist (uniqueness, character set, size, blocklists, hash).

**Famous lines are pointers.** `config/famous.txt` lists each one as a row, a word range, a check hash, an episode and a label in our own words. The build looks up the text and stops if any check fails, or if the line has a kept-out or misspelled word. `npm run corpus:find -- <some words>` prints the pointer for a line.

**Reproducibility.** The builder is deterministic: the same corpus and config always produce the same pools and hashes. All manual curation (blocklists, homophones, typos, famous lines, name fixes) lives in committed text files: in `packages/cli/src/library/config/`, or in `tools/corpus-builder/config/` for the two that only the word lists need.

**Spike: done.** See [docs/corpus-spike.md](docs/corpus-spike.md). Its measurements replaced the first estimates in §5. The builder's own numbers have since replaced the spike's.

---

## 8. Generation modes

### 1. Phrase (`passtivus`, or `passtivus regift`): the default

```
$ passtivus
nobody irons a wetsuit twice 49@
  — Nobody, "The Wetsuit" (S99E01)

22 bits · Shrinkage (weak) · good for everyday logins
That's against someone who knows it's from the show. Others face more work.
For a password manager or disk encryption, use: passtivus big-salad
```

- **The credit line is a memory hook.** It names who said the line and in which episode, and goes to stderr, so it never appears in piped output. `--copy` leaves it out, because a speaker and an episode narrow a 5-word line down to a handful, for anyone who can see the screen.
- **One line by default; `--lines 2` for two.** Each line gets its own credit.
- **Extras:** `--digits <n>` (default 2), `--symbols <n>` (default 1), `--caps <n>` (default 0), and `--place end|random` (default `end`, which is easier to remember; `random` is stronger).
- **Length:** `--length 5` (default) or a range such as `--length 4-6` for a bigger pool.
- **Famous lines** need `--famous`, are refused with the default extras (17 bits), and are never called good for anything.

### 2. Words (`passtivus big-salad`)

N random words, for example `giddyup-pendant-velvet-bania-pretzel-sponge`. Default ≥ 70 bits.
- Words come from the script wordlist: 6 of them reach 72 bits.
- `--canon <n>`: the first n words come from the canon list instead. Words are added to make up for the smaller pool.

### 3. Character (`--character kramer`)

Works in both modes: Kramer's favorite words in words mode, lines Kramer actually said in phrase mode. Draws are uniform, and the reported bits reflect the smaller pool.

| | Lines of 4–6 words | A phrase | Favorite words | `big-salad` |
|---|---|---|---|---|
| Jerry | 3,426 | 21 bits | 1,921 | 7 words, 76 bits |
| Kramer | 1,804 | 20 bits | 1,485 | 7 words, 73 bits |
| Newman | 190 | 24 bits, extras at random spots | 553 | 8 words, 72 bits |
| Uncle Leo | 35 | 21 bits, extras at random spots | – | – |

- **Lines have 4 to 6 words,** not 5, because one character says far fewer of them. When that still isn't enough for the 20-bit floor, the digits and the symbol move to random spots.
- Any character with lines works. `passtivus bookman` lists the top 20 and everyone with a word list.

### 4. Episode (later)

`--episode "The Contest"`: lines from one episode. The pools are small, so the strength shown drops to match.

---

## 9. CLI

```
passtivus                          # phrase mode
passtivus regift [options]         # the same, with another credit line (or: phrase)
passtivus big-salad [options]      # random words (or: words, gen)
passtivus library-card             # get the lines from the show, once (or: fetch-lines)
passtivus library-card <folder>    # the same, from transcripts that are already here
passtivus airing                   # hidden prompt, or: pbpaste | passtivus airing (or: check)
passtivus understudy               # practice typing a passphrase from memory (or: rehearse)
passtivus bookman                  # pool sizes, bits per pick, characters, versions (or: pools)
passtivus vandelay <file>          # save a word list of your own, or settings as JSON (or: import)
passtivus vandelay                 # print the saved settings (or: export)
passtivus festivus                 # the pole

Phrase options
      --lines <n>        lines to chain                           (default 1)
      --length <n|a-b>   words per line                           (default 5)
      --famous           draw from famous lines (weak; flagged)

Words options
  -w, --words <n>        exact word count (overrides --bits)
      --canon <n>        take the first n words from the canon list
      --imported         use your own word list, from import
      --no-double-dip    never the same word twice                  (or: --no-repeats)

Extras (both modes)
      --digits <n>       random digits                 (default: 2 phrases, 0 words)
      --symbols <n>      random symbols                (default: 1 phrases, 0 words)
      --symbol-set <s>   which symbols to use          (default: !@#$%&*?-+)
      --caps <n>         capitalize n random words     (default 0)
      --place <where>    end | random                  (default end)

Shared options
  -n, --count <n>        how many results                         (default 1)
  -b, --bits <n>         minimum targeted strength
  -s, --sep <str>        separator          (default: space for phrases, "-" for words)
      --close-talker     nothing between words, all capitalized         (or: --sep "")
      --low-talker       no capitals at all                          (or: --lowercase)
      --character <c>    one character's words or lines
  -i, --interactive      one at a time, with keys to choose
      --copy             copy instead of printing; cleared after 30 s
      --yada             show a masked version, with --copy or -i         (or: --mask)
      --out-there        look it up in known breaches, online (or: --breach-check; airing too)
      --defaults         leave out the saved settings
      --json             machine-readable output, including credits and bits
      --feats-of-strength  per-part strength breakdown; always in --json  (or: --explain)
      --no-tinsel        plain output: no color, graphics, banner or jokes
      --force            allow results below the floor (with a warning)
```

An option that belongs to another command is an error, not ignored: `passtivus --words 5` points to `passtivus big-salad`.

**`--interactive`** shows one passphrase at a time, for either mode:
- Space gets another, Enter keeps this one (it's printed as usual), `c` copies, `m` masks, `r` rehearses and `q` quits.
- It says what choosing a favorite costs: up to log₂ of how many you've seen.
- While it's masked, Enter doesn't print it: whoever is watching would see it.
- With `--out-there`, `o` looks this one up. It doesn't look up every one that comes by, because each lookup gives a little away (§5). Ctrl+C there only ends the lookup.

**`library-card`** gets the lines from the show, which phrases need:
- It takes a second or two, once, and says how far along it is. Running it again does nothing, unless something is missing or damaged.
- **Without the lines, whatever needs them says what to run,** and ends with exit code 1, also in a pipe: `passtivus library-card`, or `passtivus big-salad`, which works without. It never switches to words by itself. `bookman` and `airing` still work, and say the same. Lines that are there but can't be read count as missing, with the reason.
- If the download fails, it says where to get the two files by hand.

**`understudy`** helps you memorize a passphrase:
- It asks you to type the phrase from memory five times, with hidden input, and with waits of 5, 15, 30 and 60 s in between (Enter skips one).
- It tells you whether you got it right. After three misses in a row it stops, so you can look it up.
- Nothing is stored; the phrase lives only in the running process.

**`vandelay`** keeps settings between runs, in `~/.config/passtivus/settings.json` (or `$XDG_CONFIG_HOME`, or `%APPDATA%` on Windows). With a file it imports, and without one it exports:
- **A word list** has one word per line; Diceware's dice numbers are fine. Lines that aren't one word of letters a–z are left out and counted. It needs at least 128 words.
- **A JSON file** has default options for `phrase` and `words`, `no-tinsel`, and maybe a word list. It replaces the settings from before, but a saved word list stays unless the file has one of its own. An empty one, `{}`, clears everything. A word list replaces only the list.
- Options that are typed win. A typed option also drops a saved one that it rules out: `--words 5` drops a saved `bits`.
- Options with a name from the show are saved by that name; a file can use either.
- Import tries the settings out first, and saves nothing if they can't work. Without the lines from the show, it tries phrase settings on made-up ones: more of them than the show has, so what fails then would always fail. It says that it couldn't try everything. If saving fails half way, the old settings stay. `--force` and one-off options such as `--copy` can't be saved.
- When saved settings are part of an error, the message says so.

**How it looks** (`look.ts`), at a terminal:
- **The passphrase is alone on its line and starts at the very left**, so selecting that line copies nothing else. That rules out a box around it. Everything else has a margin, and a blank line between its parts.
- **Color never says anything by itself**, because not everybody sees it, and `NO_COLOR` turns it off. It uses the terminal's own 16 colors, so it fits light and dark themes.
- **Magenta means added at random:** the digits and symbols in a passphrase, and the bars in `--feats-of-strength` for whatever is added to the words.
- **The strength meter** has five groups worth 20 bits each, so each tier starts a new group. It's rounded down, like the number next to it.
- **Bars** show what each part adds (`--feats-of-strength`) and how large each pool is (`bookman`).
- **The wordmark** has the Festivus pole for an "I". It's on top of `--help`, and of `--interactive` if there are at least 32 rows.
- **`--interactive` always keeps the passphrase on the screen.** If there are too few rows for everything, it leaves out the header first, then the blank lines, then the end of the details.
- **`understudy` counts down** on a single line. Where a line can't be rewritten, it says once how long it takes.
- Text wraps between words, at 80 columns or less. Under 80 columns, the graphics give way to the text. If the terminal is resized, the next thing drawn goes by its new size.
- Nothing of this is in piped output. Reports such as `airing` have the same parts there, without the margin.

**Names:** where a feature has a name from the show, that's its main name: the help lists it first, and messages, examples and exported settings use it. Its plain name always works too, and the help has it right next to the other, with a description that makes sense without knowing the show. So the jokes never hide what something does.

| Main name | Plain name |
|---|---|
| `passtivus regift` | `phrase`, or nothing at all |
| `passtivus big-salad` | `words`, `gen` |
| `passtivus library-card` | `fetch-lines` |
| `passtivus airing` | `check` |
| `passtivus understudy` | `rehearse` |
| `passtivus bookman` | `pools` |
| `passtivus vandelay <file>` | `import` |
| `passtivus vandelay` | `export` |
| `--yada` | `--mask` |
| `--feats-of-strength` | `--explain` |
| `--close-talker` | `--sep ""` |
| `--low-talker` | `--lowercase` |
| `--no-double-dip` | `--no-repeats` |
| `--out-there` | `--breach-check` |

- An error about something that was typed calls it what was typed.
- `--json` keeps its plain field names and values, since programs read those. So do the two groups in a settings file, `phrase` and `words`.
- Every command has one now. Only options without a counterpart in the show go by a plain name alone.

---

## 10. Easter eggs

**Guidelines for every egg**
- It delights without getting in the way.
- It never appears in piped output, and `--no-tinsel` turns it off. The one exception is `passtivus festivus`, which always prints the pole: it was asked for by name, and the pole has no tinsel anyway.
- It reacts to output but never shapes it (Rule 3).
- It never weakens security.
- It lives in one tested registry (`core/src/eggs`).

A ✓ marks the eggs that are built: all but one.

| Egg | Trigger | Behavior | Built |
|---|---|---|---|
| **`--no-tinsel`** | flag | Plain output. *"I find tinsel distracting."* | ✓ |
| **Strength tiers** | every result | Shrinkage · Yada yada · Spongeworthy · Master of your domain | ✓ |
| **Soup Nazi** | below the floor; a bare line; lowercase with no separator | *"NO PASSPHRASE FOR YOU! Come back, one year."* | ✓ |
| **Feats of Strength** | `--feats-of-strength` (or `--explain`) | Per-part strength breakdown | ✓ |
| **Giddy-up!** | `--copy` succeeds | Kramer-style confirmation | ✓ |
| **Festivus pole** | `passtivus festivus` | ASCII aluminum pole | ✓ |
| **Festivus day** | run on Dec 23 (local time) | Holiday banner and pole | ✓ |
| **Moops** | mistyped command | *"Did you mean "words"? It's Moors, not Moops."* | ✓ |
| **What's the deal…** | `--help` header | *"What's the deal with passphrases?"* | ✓ |
| **Regift** | `passtivus regift` | The credit line reads "Regifted from…" (plain "Said by…" with `--no-tinsel`) | ✓ |
| **Everybody knows that one** | `--famous` | *"That's a famous line. Attackers know it too."* | ✓ |
| **Airing of Grievances** | `passtivus airing` (or `check`) | Lists everything wrong with your password | ✓ |
| **Bosco** | entering `bosco` in `airing` | *"Everyone knows your code is Bosco, George."* | ✓ |
| **Yada yada** | `--yada` (or `--mask`) | Masks the passphrase on screen, a real shoulder-surfing guard. Always three yadas, so it doesn't give the length away. Words mode shows the first and last word if there are at least four and the others are still worth 20 bits; a line is hidden whole, because its ends would give it away. | ✓ |
| **Talkers** | `--close-talker` / `--low-talker` | No separator / all lowercase. Both at once is refused, since word boundaries would be lost. | ✓ |
| **No double-dipping** | `--no-double-dip` (or `--no-repeats`) | No repeated words in words mode, with exact math | ✓ |
| **The Big Salad** | `passtivus big-salad` (or `words`) | A word salad: random words, tossed together | ✓ |
| **The Understudy** | `passtivus understudy` (or `rehearse`) | Practice, until you know your lines | ✓ |
| **Bookman** | `passtivus bookman` (or `pools`) | The library cop knows what's on the shelves | ✓ |
| **Library card** | `passtivus library-card` (or `fetch-lines`) got the lines | *"Take your time with these. Bookman only gets involved after 20 years."* | ✓ |
| **Vandelay Industries** | `passtivus vandelay` (or `import` and `export`) | Custom wordlists and config. *"Importer/exporter."* | ✓ |
| **Festivus miracle** | the line's credit falls on Festivus ("The Strike") by chance | *"It's a Festivus miracle!"* | ✓ |
| **That's gold!** | requesting ≥ 100 bits | Kenny Bania cameo. The trigger is the request, because strength belongs to the settings, not the string. | ✓ |
| **Serenity now!** | 10+ rerolls in interactive mode | Frank's reminder to relax, plus the reminder that picking your favorite costs bits | ✓ |
| **Get out!** | Ctrl+C in interactive mode or a hidden prompt | Elaine-style shove | ✓ |
| **It's out there** | `--out-there` finds the password in a breach | *"It's out there, and it's loving every minute of it."* | ✓ |
| *(later)* **Peterman** | `--peterman` | Describes your passphrase in catalog prose | |

---

## 11. Going public, and staying clean

Making a repo public exposes its **entire history**, so hygiene starts with the first commit.

**Done**
- ✓ This repo's commits use the GitHub no-reply address.
- ✓ The GitHub repo exists and is private: `foxbitsoftware/passtivus`. Work happens on a branch per milestone and lands through a reviewed PR.
- ✓ The npm organization `passtivus` exists, so only its members can publish under `@passtivus`. That covers `@passtivus/core` and `@passtivus/estimate`. The CLI's own name, `passtivus`, was claimed by publishing it.

**Your side (GitHub settings → Emails)**
- ✓ "Keep my email addresses private" is on. A merge made on GitHub is authored with the account's commit email, which is the no-reply address now. PRs are still merged locally, because the hooks check the merge commit there.
- ✓ "Block command line pushes that expose my email" is on.

**From Phase 0** (built)
- ✓ **Files written for strangers:**
  - `LICENSE` (MIT)
  - a README, with the non-affiliation disclaimer
  - `SECURITY.md` (how to report a vulnerability privately)
- ✓ **Guards against leaks:**
  - The `.gitignore` excludes `corpus/` and the generated line pools.
  - The leak guard (`tools/guards/`) checks staged files in the pre-commit hook, the commit's real author and committer in the commit-msg hook, and every tracked file and commit in CI. It rejects:
    - transcript paths and file names
    - generated line pools, by path (`lines/<n>.json` anywhere) or by their JSON shape
    - files over 256 KiB (the lockfile is exempt; fixtures are capped at 32 KiB)
    - script-like text in UTF-8 or UTF-16: 25 or more `NAME: words` lines or transcript CSV rows, or a table with Character and Dialogue columns
    - an author or committer email of the owner's that isn't a GitHub no-reply address (masked in the output). Only the owner can push to this repository, so the hook wants one under any name in a clone that pushes here, and CI in a PR from a branch here. In the rest of the history the owner is known by name, because anything else that tells them apart would give the address away. Contributors push to a fork, and decide for themselves.
  - The corpus spike refuses to write line pools inside the repository.
  - gitleaks scans for secrets in CI (whole history) and in the pre-commit hook when gitleaks is installed locally.
  - Each package's `files` allowlist ships only `dist/`, and until the launch every package was marked `"private": true`, so that nothing could be published by accident.
  - The hooks need `npm run setup:hooks` once per clone, because install scripts are off. It won't replace an existing `core.hooksPath` without `--force`.
  - `npm run package` cleans before packing, so stale build output never ships.

**While it was private**, and still true
- Install and test with `npm run package` plus a global install of **all three** tarballs in one command (see [the manual](docs/manual.md#from-a-clone)). With the CLI's tarball alone, npm would look for `@passtivus/core` and `@passtivus/estimate` in the public registry, and might install another version.
- **Don't pass on tarballs from before `library-card`.** Core's has the lines in it. Git ignores `*.tgz`.
- `npm run check:package` tests this install in CI.
- **All three npm names are ours** since the launch. Until then `passtivus` was open to anyone, because the organization doesn't cover a name without a scope, and `npm update --global` looks installed packages up by name.

### Going public (Phase 6)

**Decided: the lines aren't shipped; they're fetched on request.** The pools hold 32,742 lines, about 37% of all the dialogue, and the transcripts have no license. A US appeals court found in 1998 that a trivia book with 643 questions about the show infringed its copyright ([Castle Rock v. Carol Publishing](https://caselaw.findlaw.com/us-2nd-circuit/1364588.html)). *Not legal advice.*

**1. `passtivus library-card`** (or: `fetch-lines`), in a PR of its own: built ✓. §9 has what it does, §6 where it keeps the lines, and §5 what going online means for it.
- **It's part of installing.** The README and npm page give both commands together: `npm install --global passtivus`, then `passtivus library-card`. They're on lines of their own, because the PowerShell that comes with Windows (5.1) doesn't know `&&`. It isn't an npm install script: npm 12 blocks those unless the user allows them, and a password tool shouldn't go online unasked.
- `npm run build` doesn't copy the pools into core's `dist/` anymore. `check:package` runs the leak guard's rules over every file in the tarballs, and tests a fresh install before and after it has lines: the real ones if the transcripts are here, and made-up ones in CI.
- Tarballs packed before this still have the lines in them.

**2. Ready for strangers**, in a second PR: built ✓
- **A README that sells it:** fun and easy to remember first, details later, in the voice of J. Peterman's catalog. The page never names him, because there's a real J. Peterman with a real catalog: the narrator is "a man with a catalog". It has every name from the show, commands and options alike. The facts about security are in plain words, without a voice. The example is a real line, with its credit, so that people recognize it (the owner's choice on December 23, 2026: a made-up one didn't show what it's about). It's the only one, and nothing else looks like a quote from the show. The details are in [docs/manual.md](docs/manual.md).
- **Tests keep the docs right** (`tools/docs/`): every name from the show is in the README and the manual, every command in them works, the strengths and the number of lines are right, and every link leads somewhere.
- **Each package has a README and a LICENSE,** since npm takes them from the package's folder. The build copies the license, and the command's README with links that work anywhere. `core` and `estimate` have a page of their own.
- **[CONTRIBUTING.md](CONTRIBUTING.md).** The leak guard holds only the owner's commits to a no-reply address now.
- **No source maps:** they'd point to `src/`, which doesn't ship. `check:package` refuses them, and a package without a README or a license.
- **No real lines in the docs or the tools,** except for that example, which the manual and the picture show too. The others are still in the history, which isn't worth rewriting for a few short quotes.
- **A release workflow** (`release.yml`), described under "Releasing". It refuses to run while the packages are private.

**3. Owner's settings**: done ✓ (December 23, 2026)
- GitHub's two email settings (above), and two-factor login on npm.

**4. Launch, in this order**
1. ✓ `1.0.0-rc.1` is on npm, published by hand on December 23, 2026. That claimed the names, and npm's trusted publishing needs packages that exist. What npm has is byte for byte what was built here, and a fresh install works. npm also lists a `0.0.0-stage` for each: an empty placeholder that it makes for a new package.
2. ✓ The repo is public, and with it its history, PRs and CI logs. (Checked on December 23, 2026: no transcripts, pools or personal emails in any version of any file, in the PRs or in the CI logs.)
3. ✓ On: secret scanning with push protection, Dependabot alerts, private vulnerability reporting (`SECURITY.md` points to it), pinned actions only, and approval for every workflow run from an outside contributor. `main` can't be deleted or force-pushed. It doesn't require pull requests, because that would refuse the merges that are made locally.
4. ✓ The environment `npm` exists on GitHub: the owner has to approve, and only tags like `v*` can use it. It had to be there before the first tag, because GitHub makes an environment that's missing by itself, without any protection.
5. ✓ npm trusts the release workflow, once per package, and only to stage:
   ```bash
   npm trust github <package> --repo foxbitsoftware/passtivus --file release.yml --env npm --allow-stage-publish
   ```
   Still open, for the owner: disallow tokens, in each package's settings on npm.
6. ✓ `1.0.0` came out on December 23, 2026, from the workflow, and npm's provenance names this repository, `release.yml` and the tagged commit. The README's install steps work with an empty home folder and npm cache, on macOS. Not tried yet: a computer that never had it, Windows and Linux.
7. ✓ `1.0.1` came out on December 23, 2026, the same way. It fixes what the first day turned up: `library-card` tries a stalled download once more, and every command ends once its output is out (on Node 24, some didn't behind a proxy that hangs up). A fresh install works on Node 24 and 26, on macOS.

### Releasing

1. Set the new version in all three packages, in what they want of each other, and in the manual (tests find what's missing). Merge that into `main`.
2. Tag that commit `v<version>`, and push the tag. The workflow checks that the versions match the tag and that the commit is on `main`, runs every check, and packs the packages.
3. Approve the job on GitHub. It stages the packages on npm, where nobody can install them yet. It's the only job that npm trusts, so it runs no code from the repository or its dependencies.
4. Look at them on npm (`npm stage list <package>`), and approve them with a second factor (`npm stage approve <id>`): `core` first, then `estimate`, then the CLI. npm validates them first, which takes a few minutes. It adds the provenance, which says which commit and workflow they came from.

A version such as `1.1.0-rc.1` gets the tag `next`, so nobody gets it without asking. Any other becomes `latest`, and npm refuses to stage it if a higher one is out already. It only looks when staging, so approve or reject one version before staging the next. If staging stops halfway, reject what's staged before running it again: npm takes each version only once.

---

## 12. Roadmap

The first release is words mode, so it doesn't wait on phrases.

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 · Foundations** | Workspaces, strict TS, Biome, Vitest, GitHub Actions, public-ready files, hooks, leak guards | CI green on an empty skeleton. Built ✓; CI green on Node 24 and 26 plus the secret scan ✓; first code review's fixes applied ✓; merged (PR #1) ✓. |
| **1 · Core + canon** | `random`, `entropy`, words mode, extras, egg registry; hand-curated canon list | Core tests pass ✓; browser bundle check passes ✓; code review's fixes applied ✓; merged (PR #3) ✓. |
| **2 · CLI 0.1** | `words`, extras, shared options, MVP eggs, TTY vs. piped output, exit codes | Tarball from `npm pack` installs and prints a ≥ 70-bit passphrase ✓ (`npm run check:package`, in CI); code review's fixes applied ✓; merged (PR #4) ✓. |
| **3 · Corpus** | Spike, `corpus:fetch`, `corpus:build`, line pools with filters, script wordlist (now the words default) and `--canon`, famous lines | Pools build reproducibly from a pinned source ✓ (`pools.lock.json`); code review's fixes applied ✓; merged (PR #5) ✓. |
| **4 · Phrase mode** | `phrase`/`regift`, `--lines`, `--length`, extras, credit lines, "good for" guidance, `check`; phrase becomes the default | Default phrases read naturally ✓ and show the guaranteed number ✓; code review's fixes applied ✓; merged (PR #6) ✓. |
| **5 · Depth & fun** | Character mode, `rehearse`, remaining eggs, interactive mode (space rerolls, `c` copies, `q` quits), clipboard auto-clear, `pools`, `import`/`export` | CLI 1.0: built ✓; code review's fixes applied ✓; merged (PR #7) ✓. |
| **5.5 · CLI styling** | Room between the parts of the output, color with a meaning, and terminal graphics: a strength meter, bars, a wordmark, key hints, a live countdown (§9) | Every command is easy to scan on light and dark terminals; piped passphrases, settings and errors don't change by a byte; no new dependencies. Built ✓; code review's fixes applied ✓; merged (PR #8) ✓. |
| **5.6 · Show names and breach check** | The show's names come first in the help, messages and saved settings, and the plain ones still work (§9); `--out-there` looks passwords up in known breaches (§5) | Everything that worked before still does ✓; nothing goes online without `--out-there` ✓; checked against the real API ✓. Built ✓; code review's fixes applied ✓; merged (PR #9) ✓. |
| **6 · Go public** | The CLI, without the lines: `library-card`, files for strangers, a release workflow, npm publish (§11) | `library-card` built ✓, code review's fixes applied ✓, merged (PR #10) ✓. Files for strangers and the release workflow built ✓, code review's fixes applied ✓, merged (PR #11) ✓. Owner's settings ✓ (step 3 of 4). The repo is public ✓, and `1.0.0` is on npm ✓ (step 4 of 4). `npm install --global passtivus`, then `passtivus library-card`, works on a clean computer; no published file has a line in it, except for the README's example and the easter eggs' catchphrases; `1.0.0` comes from CI with provenance |
| **7 · Web app** | Static client-side web app on `core`, CSP, offline PWA. Where it gets the lines is decided then. | A public site with the same guarantees |

### Backlog

- **Word swaps.** Replace a few words in a real line with random words of the same part of speech ("these *pendants* are *hiding* me *sleepy*"). Each swap adds about 10–11 bits while keeping the line's rhythm.
  - Needs part-of-speech tagging and verb forms in the builder.
  - Lines that differ only in swappable words must count once.
- **Untargeted estimate.** A language model of general English (with no Seinfeld knowledge) could estimate how hard a line is for a generic attacker. zxcvbn can't; see the spike.
- **Breach check without going online.** The full list is tens of GB, but a compact filter (for example, a Bloom filter of the most common entries) might allow `--out-there` with no network, and with nothing given away (§5).
- **Breach check in the web app.** The API allows requests from any site. The CSP allows that one host only when the check is on.
- **Bring your own corpus in the web app.** A local file picker. The CLI's version is part of `library-card` (§11).
- **Line templates.** Real sentence shapes with every content word blanked; phrases that need no transcripts.
- **Episode mode**, **Peterman**, a **standalone binary** for Homebrew.

### Testing strategy

- **Rejection sampling:** tested deterministically with an injected RNG, by feeding edge values that must be rejected.
- **Statistical smoke test:** a chi-squared test over many draws. It can't *prove* uniformity, but it catches gross bias bugs.
- **Entropy math:** unit tests for every mode, including:
  - duplicate lines counted once
  - the worst-case floor across length ranges
  - extras at the end vs. at random spots
  - `--lines 2`, `--canon`, `--no-double-dip` and all lowercase with no separator
  - lines that run together
- **Estimates:** never above the generator's own number for anything Passtivus makes, apart from the exceptions in §5.
- **Corpus builder:** runs on a made-up fixture corpus checked into the repo. The real build is checked against `pools.lock.json`, locally only.
- **CLI golden tests:** TTY vs. piped output, `--json` schema, exit codes, `--no-tinsel`, every key of the interactive mode.
- **Clipboard:** stand-in tools and a file, never the real clipboard.
- **Breach check:** a stand-in list and a local server, never the real service. The test host throws if anything goes online unasked, and a test makes sure that only `breaches.ts` and `library/download.ts` can.
- **Lines from the show:** made-up transcripts and a local server. The real files are tried by hand, and by `check:package` where they are.
- **Pool integrity:** uniqueness, character set, sizes, blocklist, hash.

---

## 13. Risks & open questions

### Risks

| Risk | Mitigation |
|---|---|
| **Real lines are weak against a targeted attacker** | Guaranteed number shown; "good for" guidance; `--lines 2`, `--place random`, words mode; bare lines refused |
| **People assume a phrase is stronger than it is** | Only the guaranteed number is shown, because the spike showed estimators overrate sentences |
| **Generic lines** ("what are you talking about") are weak even untargeted | Dropped by default (44% of 5-word lines, costing 0.8 bits) |
| **The transcript source disappears** | It's someone else's repository. `library-card` also takes files that you already have, and words mode never needs them. |
| **Transcript quality** (scraped fan transcripts) | Quirks catalogued in the spike, each with a builder fix. Wording hasn't been checked against a second source. |
| **Copyright & trademark** | No lines in git or in any package, except for one short, credited one as the README's example and the catchphrases in the easter eggs (§10); people fetch them themselves (§11). That lowers the risk but doesn't remove it: the transcripts have no license, and Passtivus points to them. *Not legal advice.* Keep "Seinfeld" out of the name and logo, and add a non-affiliation disclaimer. |
| **Offensive content in the corpus** | Blocklist, filter and manual review |
| **Easter-egg scope creep** | The MVP egg list is fixed; everything else is tied to a later phase |
| **`check` false confidence** | Proven estimator plus Seinfeld-line detection, always labeled as an estimate |

### Needs your input

1. **Web framework:** can wait until Phase 7.
