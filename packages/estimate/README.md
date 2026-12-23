# @passtivus/estimate

Estimates how strong an existing password is, and lists what's wrong with it. It's what `passtivus airing` uses, in [Passtivus](https://github.com/foxbitsoftware/passtivus), a passphrase generator about nothing.

If you're here to check a password, you want the command instead: [`passtivus`](https://www.npmjs.com/package/passtivus).

```bash
npm install @passtivus/estimate
```

```js
import { createEstimator } from "@passtivus/estimate";

const estimate = createEstimator();
const { bits, grievances } = estimate("my dog ate the red couch");
grievances[0].text; // "It reads like a sentence. Attackers have lists of quotes, titles and lyrics."
```

Nobody can tell how strong a password is without knowing how it was made, so this errs on the low side. It reads the password in several ways, as [zxcvbn](https://github.com/zxcvbn-ts/zxcvbn) does, as a sentence, as random words and as a line from the show, and goes by the weakest. It never repeats the password in what it says, and it never goes online.

- **Create the estimator once.** Loading the word lists takes a moment.
- **It only knows the lines you give it:** `createEstimator({ famous, pools })`, with a `LinePool` from [@passtivus/core](https://www.npmjs.com/package/@passtivus/core) for the famous ones and a list of them for the rest. This package has none in it.

## Unofficial

Passtivus is a fan project. It is not affiliated with, endorsed by or sponsored by the creators, producers, broadcasters, distributors or rights holders of *Seinfeld*.

[MIT license](https://github.com/foxbitsoftware/passtivus/blob/main/LICENSE)
