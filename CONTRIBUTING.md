# Contributing

Bug reports, ideas and pull requests are welcome. For anything bigger than a fix, open an issue first, so that nobody builds something that doesn't fit. Security problems go to [SECURITY.md](SECURITY.md) instead, privately.

## Three rules

- **Nothing from the show.** No lines, no transcripts and no quotes, in code, tests, docs, commit messages or issues. Use made-up ones, such as "nobody irons a wetsuit twice". Single words are fine. The only exceptions are the one real line in the README, which the manual shows too, and the catchphrases in the easter eggs (PLAN.md §10).
- **Never weaken the randomness, and never overstate the strength.** [PLAN.md](PLAN.md) §5 has the rules. A new option needs a test that the strength shown is exact.
- **The name from the show comes first,** in the help, the messages and the docs. A new command or option gets a plain name too (PLAN.md §9).

## Getting started

You need Node.js 24 or later.

```bash
npm ci                 # install (dependencies can't run install scripts: see .npmrc)
npm run setup:hooks    # once per clone: turn on the git hooks (leak guard, secret scan, lint)
npm run check          # lint, type-check, test, browser and install checks, leak guard: what CI runs
```

You don't need the transcripts, because the tests use made-up lines. To try phrases by hand, run `npm run build`, then `node packages/cli/dist/bin.js library-card`.

| Script | What it does |
|---|---|
| `npm run build` | Compile every package to `dist/`, and add the files that ship with it |
| `npm test` | Run the tests (`npm run test:watch` to keep them running) |
| `npm run lint` | Lint and format-check with Biome (`npm run format` fixes what it can) |
| `npm run typecheck` | Build, then type-check the tests and tools |
| `npm run check:browser` | Bundle the built core for browsers and run it without Node (needs a build) |
| `npm run check:package` | Pack the packages, make sure that nothing from the show ships, install them into an empty folder and run the command (needs a build) |
| `npm run guard` | Make sure that no transcripts, line pools, oversized files or personal emails of the owner's are tracked |
| `npm run package` | Clean, build and pack every package into a `.tgz` |
| `npm run corpus:fetch` | Download the transcripts into `corpus/`, which git ignores |
| `npm run corpus:build` | Build the lines and the word lists from them, and compare the result with the lock file |
| `npm run corpus:find -- <words>` | Find a line in the transcripts, to add it to the famous ones |

## Where things are

```
packages/core      the generator: no dependencies, no Node APIs, runs in browsers too
packages/estimate  strength estimates for passtivus airing, built on zxcvbn-ts
packages/cli       the passtivus command, and the part that builds the lines
tools/             the word lists' builder, the checks, the leak guard and the git hooks
```

[CLAUDE.md](CLAUDE.md) has more about how the code fits together. It's written for a coding assistant, but it's just as true for people. [PLAN.md](PLAN.md) has the reasons behind it.

## Why the lines aren't here

Phrases are picked from lines that are built from fan-made transcripts. Neither is in this repository or in the packages: everyone gets them with `passtivus library-card`. Git ignores `corpus/`, the leak guard looks for transcripts and lines in the pre-commit hook and in CI, and `npm run check:package` looks for them in the packages. Famous lines are listed only as pointers into the transcripts, not as text.

## Your pull request

- Keep it to one thing, and run `npm run check` first.
- Change the docs along with the code: the README for the tour, [the manual](docs/manual.md) for the details, and `PLAN.md` for a decision.
- A new dependency needs a good reason. `core` has none, and stays that way.
- **The email address in your commits becomes public** with them. To keep yours private, use [the one that GitHub gives you](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address).
- What you contribute is under the [MIT license](LICENSE), like everything else here.
