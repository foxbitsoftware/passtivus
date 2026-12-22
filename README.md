# Passtivus

> **Passphrases for the rest of us!**
> *A passphrase generator about nothing.*

Passtivus makes memorable passphrases from a certain 1990s sitcom about nothing.

- **Phrases:** a real line from the show, word for word, with random digits and symbols mixed in, plus a credit line saying who said it and in which episode.
- **Words:** random words from the show's vocabulary, diceware-style, for when you need the most strength per word.

The jokes are decoration; the numbers are honest. Every random choice comes from a cryptographically secure source, and every result shows the strength it can guarantee against an attacker who knows exactly how Passtivus works.

## Status

Early development, and not released yet. The generator for words mode works as a library (`packages/core`); the command line comes next. The plan, the security model and the roadmap are in [PLAN.md](PLAN.md).

## Development

You need Node.js 24 or later.

```bash
npm ci                 # install (dependency install scripts are disabled in .npmrc)
npm run setup:hooks    # once per clone: turn on the git hooks (leak guard, secret scan, lint)
npm run check          # lint, type-check, test, browser check, leak guard: what CI runs
```

| Script | What it does |
|---|---|
| `npm run build` | Compile every package to `dist/` |
| `npm test` | Run the tests (`npm run test:watch` to keep them running) |
| `npm run lint` | Lint and format-check with Biome (`npm run format` fixes what it can) |
| `npm run typecheck` | Build, then type-check the tests and tools |
| `npm run check:browser` | Bundle the built core for browsers and run it without Node (needs a build) |
| `npm run guard` | Make sure no transcripts, line pools, oversized files or personal emails are tracked |
| `npm run package` | Clean, build and pack every package into a `.tgz` |

### Layout

```
packages/core   the generator: no dependencies, no Node APIs, runs in browsers too
packages/cli    the passtivus command
tools/          the corpus builder, browser check, leak guard and git hooks
```

### Transcripts are not included

Phrase mode builds its line pools from fan-made transcripts. They stay out of this repository: `corpus/` and the generated pools are git-ignored, and the leak guard blocks them in the pre-commit hook and in CI.

## Disclaimer

Passtivus is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*. The show's name is used only to describe where the lines come from.

## License

[MIT](LICENSE)
