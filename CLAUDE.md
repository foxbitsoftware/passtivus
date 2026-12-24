# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Passtivus is a Seinfeld-themed passphrase generator: a CLI now, with a static web app planned later. `PLAN.md` is the source of truth for the following, so read the relevant section before building a feature:
- decisions (§2)
- the security model (§5)
- architecture (§6)
- corpus pipeline (§7)
- CLI surface (§9)
- easter eggs (§10)
- public-readiness rules (§11)
- roadmap and backlog (§12)

**`PLAN.md` isn't in the repository** (the owner's decision, December 24, 2026). Git ignores it, and the owner has it on their own computer.
- Keep it up to date there, but never commit it, and mention it nowhere but in this file.
- A clone or another worktree doesn't have it. If it's missing, ask the owner.
- Commits from before that still have it. Checking one out overwrites the local file without a warning, and going back deletes it, so copy it somewhere else first.

`packages/cli/src/library/pools.lock.json` holds the real pool sizes. [docs/corpus-spike.md](docs/corpus-spike.md) is the early measurement behind the plan, and its numbers are out of date.

Roadmap status: Phases 0 (foundations), 1 (core: randomness, strength math, words mode, extras, eggs), 2 (the CLI's `words` command), 3 (corpus: line pools, script wordlist, famous lines), 4 (phrase mode, now the default, and `airing`), 5 (character mode, interactive mode, `rehearse`, `import`/`export`, a clipboard that clears itself: CLI 1.0), 5.5 (CLI styling) and 5.6 (names from the show first, and the breach check) are built. Phase 6 (going public, without the lines) is done: the repo is public, and the packages have been on npm since December 23, 2026 (`npm view passtivus version` shows the latest). PLAN.md §11 says how, and how to release. Next is Phase 7 (the web app).

## Commands

```bash
npm ci && npm run setup:hooks   # setup:hooks is needed once per clone (install scripts are off, see below)
npm run check                   # everything CI runs: lint, typecheck, test, check:browser, check:package, guard
npm run build                   # tsc -b → packages/*/dist, then copy the lists that library-card reads, and the README and licenses
npm run clean                   # delete dist/, build info and those copies (tsc -b --clean leaves stale outputs)
npm run package                 # clean, build, then npm pack every workspace into ./*.tgz
npm run typecheck               # build, then type-check tests/tools via root tsconfig.json
npm test                        # vitest run (no build needed)
npx vitest run tools/guards/leaks.test.ts   # one file
npx vitest run -t "masks addresses"         # one test by name
npm run lint                    # biome check; `npm run format` applies fixes
npm run check:browser           # bundle packages/core/dist and run it without Node (build first)
npm run check:package           # leak-check the packed tarballs, install them offline in a temp folder and run them (build first)
npm run guard                   # leak guard over all tracked files, and the emails in the owner's commits
node packages/cli/dist/bin.js --help        # run the built CLI
node packages/cli/dist/bin.js library-card corpus   # get the lines from corpus/ instead of online
npm run corpus:fetch            # download the pinned transcripts into corpus/ (git-ignored)
npm run corpus:build            # rebuild the word lists, and the lines into corpus/lines; fails if anything differs from pools.lock.json
npm run corpus:build -- --update   # accept a changed result, after changing the rules or config
npm run corpus:find -- some words  # print the famous.txt pointer for a line
```

## Architecture

npm workspaces: `packages/core` (`@passtivus/core`), `packages/estimate` (`@passtivus/estimate`, only for `check`) and `packages/cli` (`passtivus`). PLAN.md §6 also lists `packages/web`; it doesn't exist yet.

**`core` must run unchanged in Node and browsers.** Three independent checks enforce this:
- `packages/core/tsconfig.json` sets `lib: ["es2024"]` and `types: []`, so Node and DOM globals don't type-check.
- A Biome override bans `node:*` imports, `process` and `console` in `packages/core/src` (test files excepted).
- `tools/checks/browser-bundle.ts` bundles the built core with Rolldown and generates a passphrase in a bare `node:vm` context. It also rejects `Math.random`. `check-browser.ts` runs it; scripts get an entry file of their own instead of `import.meta.main`, which Node 24.0 and 24.1 lack. Keep `rolldown` on the version Vite uses, so only one copy is installed.

Core has zero runtime dependencies. Inject anything host-specific (the RNG, the clock) as a parameter. Never expose a seed from the CLI or web app. Predictable random sources for tests live in `packages/core/test/`, outside `src/`, so they can't ship.

**How core generates** (`packages/core/src`):
- `planWords(options)` and `planPhrase(options)` check the settings and return a recipe: the strength and a `generate(random)` that goes with it. A new mode should follow the same shape, so a number can't be shown for other settings.
- It throws `SettingsError` (CLI exit 1) or `RefusedError` (exit 2, below 20 bits without `force`).
- `extras.ts` adds digits, symbols and capitals for every mode, and joins the result.
- The strength is exact only while different picks always give different strings. If you add an option, add a case to "the strength shown is exact" in `words.test.ts` and `phrase.test.ts`, which count every distinct output and compare it with `2^bits`.
- `generate` calls `checkSource(random)` before the first pick, so a source that does nothing throws instead of repeating one passphrase. New modes must do the same.
- When lines vary in length, results aren't equally likely, and the strength is that of the likeliest one. `strengthFor` in `phrase.ts` takes the weakest of every possible word count, and counts lines that run together ("one two" + "three" = "one" + "two three").
- Core ships no lines and can't read files. A host loads the JSON, and `readLines` and `LinePool` turn it into a pool.
- `WordPool` and `LinePool` are the only ways to make a pool. They refuse duplicates, and their lists are frozen. The canon list has exactly 512 words; swap words rather than adding them. The script wordlist (`words/script.ts`, exactly 4,096) and the characters' word lists (`words/characters.ts`) are generated, so never edit them by hand.
- With `canon: n`, the first n places draw from the canon list and the rest from the script wordlist. The lists overlap, so the places must stay fixed or the count stops being exact.
- `glue.ts` counts how many ways a result can be read when words run together in lowercase. `runsTogether` in `extras.ts` says when that applies, and the strength then loses that much.
- `eggs/registry.ts` holds every easter egg. `hatch(event, { tinsel })` returns their text. Events never carry a passphrase.

**Two TypeScript configs, on purpose:**
- `tsconfig.build.json` is a solution file. Its project references emit `dist/` for each package, with test files excluded.
- Root `tsconfig.json` is `noEmit`. It type-checks tests, `tools/**/*.ts` and `vitest.config.ts`.
- Both the root tsconfig `paths` and the vitest `resolve.alias` map `@passtivus/core` to `packages/core/src/index.ts`. Tests therefore run against sources without a build, while the CLI's real build resolves core through the workspace symlink to `dist/`.
- If you add a package, update all three places: the build references, `paths`, and the vitest alias.

**`estimate`** (`packages/estimate`) reads a password in several ways and goes by the weakest: zxcvbn's score, lines from the show, sentences and random words. Tests hold it to two rules: it never rates anything Passtivus makes above its real strength, and it never repeats the password. A new word list or option needs a case there. Lines from `--character` are the exception: they're rated like any line (PLAN.md §5).

**TypeScript style that the config enforces:**
- Relative imports use `.ts` extensions; `rewriteRelativeImportExtensions` rewrites them to `.js` on emit, and Biome's `useImportExtensions` requires them.
- `erasableSyntaxOnly` means no enums, namespaces or parameter properties.
- `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` and `noPropertyAccessFromIndexSignature` are on.

**CLI shape:**
- `packages/cli/src/cli.ts` exports `run(argv, host)`, which resolves to an exit code. `host.ts` lists everything it needs from outside (streams, terminal, keys, clock, randomness, color, clipboard, the shelf with the lines, saved settings, a typed password, leaked hashes, downloads, and doing something without being disturbed by keys), and `bin.ts` is the thin wrapper that supplies the real ones. Tests pass `fakeHost()` from `packages/cli/test/`.
- `options.ts` holds every option, and which command takes it. Mention new ones in `help.ts`, or a test fails. An option that would do nothing (`--place` without extras, or `--words` for a phrase) is an error, not ignored.
- **Names from the show come first** (PLAN.md §9, "Names"): use them in the help, messages, docs and examples. The plain name always works too, and the help has it as `(or: --mask)`. A new command gets both, in `COMMANDS` (`cli.ts`). `vandelay` imports with a file and exports without one (`commandFor`).
- In the code it's the other way around: `withPlainNames` sets the plain option (`--mask`) for the show's (`--yada`), so check only the plain one. A new pair goes in `SHOW_NAMES` (`options.ts`). Settings are saved by their main names (`onlyMainNames`), and read by either.
- `phrase.ts` (the default command) and `words.ts` each turn options into a `Plan`, and `generate.ts`, or `interactive.ts` with `-i`, does the rest the same way for both. `check.ts` loads the estimate package only when it runs.
- `run` maps the errors in `EXPECTED` to exit `1`, and `RefusedError` to `2`.
- When generating, only passphrases go to stdout. Strength, credits, banners and jokes go to stderr. Piped output drops all of that except errors, the `--force` warning, and what `--feats-of-strength` and `--out-there` were asked for. `--help`, `--version`, `festivus` and the report from `airing` print to stdout.
- With `--copy`, credits are left out: speaker and episode give most of a line away to anyone who can see the screen.
- `library-card.ts` gets the lines, and is loaded only for that. `shelf.ts` keeps them in the user's data folder, one folder per edition, and checks each file's hash whenever it's read. Whatever needs lines gets a `NoLinesError` without them, whose message says what to run. Never fall back to words, or to other lines: `standIns` (`lines.ts`) only checks settings for `vandelay`. Saving has to work while another `library-card` saves too, so never delete the lines' folder in place; move it away first. To try it by hand, set `XDG_DATA_HOME` to a scratch folder too.
- `password.ts` reads a password from a hidden prompt or a pipe. Never print one, or any part of it, not even in an error. Whatever follows `airing` or `understudy` on the command line is taken for one: `passwordTyped` in `cli.ts` answers without quoting it.
- `tinsel` (a terminal, and no `--no-tinsel`) decides about jokes, color and graphics; `run` hands commands a host that doesn't color without it.
- `look.ts` has the layout, the meter, the bars and the wordmark (PLAN.md §9, "How it looks"). Commands return `Section`s, and `page` or `layOut` puts the margin and blank lines around them. A passphrase never goes through those: `paintPassphrase` colors it, and it stays alone on its line, at the very left. Draw only if `hasRoomToDraw`. `host.columns` and `host.rows` are live, so read them when drawing, and don't copy them with `{ ...host }`.
- In tests, `fakeHost` prints plain text. Pass `style: marked` only to test color: with tags in it, a test that a passphrase isn't on the screen can't fail.
- `settings.ts` reads and merges what `vandelay` saves. An option can be saved only if it's in `SAVABLE` (`options.ts`): never add `force`. Options that rule each other out go in `RIVALS`, so that typing one drops the other. Saving writes a new file and renames it, so that a failure leaves the old settings alone. To try it by hand, set `XDG_CONFIG_HOME` to a scratch folder.
- `terminal.ts` has raw keys, waiting and the second screen. Leave raw mode after every key, so a crash can't leave the terminal in it. For something slow, `undisturbed` keeps keys off the screen until it's done, and Ctrl+C aborts its signal. Use it only when `host.keyboard` is true: it reads stdin.
- `clipboard.ts` runs the system's own tool and passes the text through stdin. `clear-later.ts` is a separate process that outlives the command and clears it. Promise that only after it has answered that it has the job. Nothing imports that file, so `check:package` makes sure it ships. Tests must not touch the real clipboard; to try `pbcopy` by hand, use `-pboard ruler`.
- Only two files go online (PLAN.md §5, "Going online"), and a test enforces it: `library/download.ts` for `library-card`, and `breaches.ts` for `--out-there`. `download.ts` tries twice: first with `fetch`, which follows `NODE_USE_ENV_PROXY` on every Node 24, then with `node:https`, because the second try needs a connection that nothing has used. The rest of this point is about `breaches.ts`. A failed lookup, or an answer that isn't a list of hashes, is an error (`LookupError`), never "not found". What was looked up stays with its result (`Made.breaches`), so that every way of printing it can say what that cost. When one lookup fails, abort the others, or they keep the process alive. The request must not mention Passtivus: that would tell whoever sees it how the password was made. `fakeHost` throws if a test goes online without being given a `leakedHashes` or a `download`.
- `bin.ts` exits quietly on EPIPE (`passtivus | head -1`), and otherwise once everything is printed (`exitOnceWritten`), whatever is still running: on Node 24, `fetch` never stops asking a proxy that hangs up. So a command has to await what it starts.
- Arguments are parsed with `node:util` `parseArgs`.

**Tools** (`tools/**/*.ts`) are run directly by Node's type stripping, so they have no build step.

**Docs:**
- `README.md` is the tour, told by "a man with a catalog": never name him, and keep the part about security in plain words. `docs/manual.md` has the details, `CONTRIBUTING.md` is for developers, and `packages/{core,estimate}/README.md` are those packages' pages on npm.
- `packages/cli/README.md` and every package's `LICENSE` are copies that the build makes (`tools/copy-docs.ts`), and git ignores them. Edit the ones in the root.
- `tools/docs/docs.test.ts` checks the names from the show, the commands, their strengths, the number of lines, the links, and that the example is the same everywhere. A new name goes in both the README and the manual.

**From transcripts to lines** (`packages/cli/src/library/`), which ships with the CLI:
- `line-files.ts` has the pure functions: `readSpeeches(transcripts, config)`, then `buildLineFiles(speeches, config, source)`. The steps run in this order: `transcript.ts` (rows to speeches) → `sentences.ts` → `line-pools.ts` (filters and dedup), with `famous.ts` alongside.
- It imports nothing from outside its folder, not even core, so that the tools can run it without a build.
- `edition.ts` has the transcripts' hashes and what has to come out of them. Anything that changes the lines changes the edition's ID, and then everyone has to run `library-card` again.
- `tools/copy-library.ts` is the last step of `npm run build`. It copies `config/` and the lock next to the compiled code.

**Corpus builder** (`tools/corpus-builder/`): the same lines, plus the word lists that core ships.
- `buildPools(sources, config)` in `pools.ts` is a pure function from the two CSVs and the config to file contents. It adds `script-words.ts` and `character-words.ts` to the steps above. `build.ts` is the entry file that reads, compares with the lock and writes.
- Every judgment call is a word list in one of the two `config/` folders, not code. After changing one, run `corpus:build -- --update` and commit `pools.lock.json`, `script.ts` and `characters.ts` with it.
- `library/config/famous.txt` holds pointers (row, word range, check hash, episode, label), never the lines' text. Labels are in our own words. There are exactly 256.
- CI can't rebuild, because it has no transcripts. `library.test.ts` and `corpus-builder.test.ts` use made-up fixtures, and `committed.test.ts` checks the committed files against each other and the lock.
- `spike.mjs` is the old measuring script, kept only so docs/corpus-spike.md can be reproduced.

## Security invariants (don't break these)

PLAN.md §5 has the reasons.

- **Randomness:** only `crypto.getRandomValues`, with rejection sampling. No `Math.random` and no modulo bias.
- **Uniform picks:** every pick is uniform over its pool, and each distinct line counts once. Modes choose *which* pool, never the odds within it.
- **No filtering or rerolling at generation time.** Unwanted lines are removed when the pools are built. Easter eggs may react to output but never change it. The only defined exception is `--no-double-dip`.
- **Shown strength is the targeted (guaranteed) number only**, computed as Σ log₂(pool size). Use the worst case when lengths vary. Never show a zxcvbn-style number for generated phrases: the spike showed those estimators badly overrate real sentences.
- **Output rules:**
  - No telemetry or logging. No network, except for two things that have to be typed: `library-card` downloads the transcripts, and `--out-there` sends 5 characters of a password's SHA-1 hash. `--out-there` can't be saved, and a generated result must say what it leaves to guess: those characters are worth 20 bits.
  - Secrets are never read from argv.
  - Output with no separator must be TitleCase.
  - A bare line, with no random digit or symbol, is refused without `--force`.

## Repo hygiene (public since December 23, 2026: whatever is pushed, everyone can see)

- **Never commit transcripts.**
  - `corpus/` (raw CSVs and generated lines, local only) and line pools (`packages/*/data/lines/`, where they used to be, and `lines/<n>.json` anywhere) are git-ignored.
  - Don't paste transcript excerpts into code, tests or docs, famous lines included. The owner allows one line, as the example in the README, its picture and the manual: don't add others. Test fixtures must be synthetic and go in `tools/corpus-builder/fixtures/` (32 KiB cap).
- **The leak guard** (`tools/guards/`) runs from the git hooks in `.githooks/` and in CI. The pre-commit hook checks staged files, commit-msg checks the commit's real identity (`git var`), and CI checks every tracked file and commit. It rejects:
  - transcript paths and file names
  - line pools, by path (`lines/<n>.json` anywhere) or by shape (`[text, episode, character, count]` JSON)
  - files over 256 KiB
  - script-like text (UTF-8 or UTF-16): `NAME: words` lines, transcript CSV rows, or a Character/Dialogue header
  - an author or committer email of the owner's that isn't a GitHub no-reply address. Commits that only the owner can have pushed need one under any name: in a clone whose `origin` is this repository (the hook), and in a PR from a branch here (`--ours`, in CI). In the rest of the history it knows the owner by name, because contributors decide for themselves

  When adding a rule, change `leaks.ts` and its test together.
- **Commits** use the repo-level `user.email`, a `@users.noreply.github.com` address. Keep personal emails out of commits and files.
- **Merge PRs locally** (`git merge --no-ff <branch>` on an up-to-date `main`, then push), so that the hooks check the merge commit. The owner has turned on GitHub's "Keep my email addresses private" (December 23, 2026), so a merge made on GitHub wouldn't show a personal address either. GitHub marks the PR merged once its commits reach `main`.
- **Pre-commit lint** (`tools/hooks/lint-staged.ts`) checks the staged versions of files, not the working-tree copies. A partly staged file is judged by what will actually be committed.
- **`.npmrc` sets `ignore-scripts=true`.** Lifecycle and pre/post scripts never run, so don't rely on them; use an explicit `npm run` step instead. Versions are saved exact.
- **Dependency budget:** core has none, and the CLI has only core and estimate (it shells out to the system's clipboard tool). zxcvbn-ts is only in `estimate`, which the CLI loads only for `check`.
- **Packages:** each package's `files` ships only `dist/` (npm adds the README and the license). They're not `"private": true` anymore since the launch PR (PLAN.md §11, "Going public"), so nothing stops `npm publish`: never run it without `--dry-run` unless the owner asks. Nothing from the show ships but single words, the README's example and the catchphrases in the easter eggs (PLAN.md §10): `check:package` runs the leak guard's rules over every packed file.
- **Releases** come from `.github/workflows/release.yml`, when a `v*` tag is pushed (PLAN.md §11, "Releasing"). Never push such a tag, or publish anything, unless the owner asks for it. The job that npm trusts must not run code from the repository.
- **Biome Markdown formatting is off on purpose,** so it doesn't reformat the docs.
- **CI** (`.github/workflows/`) pins actions by commit SHA, and pins gitleaks by version and SHA-256. Keep both pinned when updating.
