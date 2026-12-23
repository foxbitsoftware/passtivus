# @passtivus/core

The generator behind [Passtivus](https://github.com/foxbitsoftware/passtivus), a passphrase generator about nothing. It makes the passphrases and works out how strong they are. It has no dependencies, and runs in Node and in browsers.

If you're here for a passphrase, you want the command instead: [`passtivus`](https://www.npmjs.com/package/passtivus).

```bash
npm install @passtivus/core
```

## Random words

```js
import { planWords } from "@passtivus/core";

const recipe = planWords({ words: 6 });
recipe.strength.bits; // 72
recipe.generate(crypto); // "location-surround-aluminum-nectarine-thumb-nightclub"
```

`planWords` and `planPhrase` check the settings and return a recipe: its strength, and a `generate` that goes with it. So a number can't end up next to a passphrase that was made some other way.

- **The strength is what it can guarantee,** against someone who knows the settings and every list. It isn't an estimate.
- **`generate` takes the source of randomness.** Pass `crypto`, and nothing else.
- **Settings that make no sense** throw a `SettingsError`. Below 20 bits it's a `RefusedError`, unless you set `force`.

## Phrases

This package has no lines from the show in it. The command builds them on your computer, and `planPhrase` works with any lines you bring:

```js
import { LinePool, planPhrase } from "@passtivus/core";

const lines = [
  {
    text: "nobody irons a wetsuit twice",
    credit: { speaker: "Nobody", episode: "S99E01", title: "The Wetsuit" },
  },
  // …about 1,050 in all, or it's refused for being below 20 bits
];
const pool = new LinePool("line", lines);
const { passphrase, credits } = planPhrase({ pool }).generate(crypto);
```

## Unofficial

Passtivus is a fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*.

[MIT license](https://github.com/foxbitsoftware/passtivus/blob/main/LICENSE)
