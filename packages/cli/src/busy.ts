/** Says that something is going on, so that nobody thinks it's stuck. */
import type { Host } from "./host.ts";
import { layOut, MARGIN } from "./look.ts";

/**
 * Shows a line while something runs. It's gone afterwards, and `work` can change it. Where a line
 * can't be written over, it's printed once and stays. In a pipe there's nothing.
 */
export async function whileBusy<T>(
  says: string,
  host: Host,
  work: (say: (line: string) => void) => Promise<T>,
): Promise<T> {
  const { redraw } = host;
  if (!host.interactive || redraw === undefined) {
    if (host.interactive) host.stderr(layOut([[says]], host));
    return work(() => {});
  }
  const say = (line: string) => redraw(MARGIN + line);
  say(says);
  try {
    return await work(say);
  } finally {
    redraw("");
  }
}
