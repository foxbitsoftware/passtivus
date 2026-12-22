/** Hides a passphrase from anyone who can see the screen, for --mask. */

/**
 * "giddyup yada yada yada sponge", or only the middle if the ends can't be shown. There are
 * always three, whatever it hides, so that nobody can count the words. Digits, symbols and
 * capitals are left out altogether.
 *
 * Never show the ends of a phrase: they are enough to tell most lines apart.
 */
export function maskEnds(passphrase: string, word: string, showsEnds: boolean): string {
  const middle = [word, word, word];
  if (!showsEnds) return middle.join(" ");
  // Without a separator, every word starts with a capital.
  const words = passphrase.match(/[A-Za-z][a-z]*/g) ?? [];
  return [words[0], ...middle, words.at(-1)].join(" ").toLowerCase();
}
