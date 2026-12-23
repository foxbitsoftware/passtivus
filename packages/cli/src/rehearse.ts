import { SettingsError } from "@passtivus/core";
import type { Host } from "./host.ts";
import { bar, done, hasRoomToDraw, layOut, MARGIN, page } from "./look.ts";
import { askFor, onePassword } from "./password.ts";

/** How long to wait before each round, in seconds. Forgetting a little is what helps. */
const WAITS = [0, 5, 15, 30, 60];
const TRIES = 3;

/** The rehearse command: practice typing a passphrase from memory. Nothing is stored. */
export async function rehearseCommand(tinsel: boolean, host: Host): Promise<void> {
  if (!host.keyboard) throw new SettingsError("rehearse needs a terminal to type in");
  const passphrase = onePassword(await askFor("Passphrase to practice", host));
  host.stderr(`${layOut([[await rehearse(passphrase, tinsel, host)]], host)}\n`);
}

/** Asks for it a few times, further and further apart. Returns how that went. */
export async function rehearse(passphrase: string, tinsel: boolean, host: Host): Promise<string> {
  const rounds = WAITS.length;
  const intro = [
    `You'll type it ${rounds} times in about 2 minutes, without seeing it.`,
    "Nothing is saved.",
  ];
  host.stderr(page([intro], host));
  for (const [round, seconds] of WAITS.entries()) {
    if (seconds > 0) await wait(seconds, host);
    const past = round > 0 ? host.style("green", "●".repeat(round)) : "";
    const progress = tinsel ? `${past}${"○".repeat(rounds - round)}  ` : "";
    const prompt = `${host.interactive ? MARGIN : ""}${progress}From memory, ${round + 1} of ${rounds}: `;
    if (!(await recall(passphrase, prompt, tinsel, host))) {
      return `That's ${TRIES} misses in a row. Have another look at it, then start over.`;
    }
  }
  return `${done(tinsel, host)}That's ${rounds} out of ${rounds}. It's yours now.`;
}

/** Counts down, on a line that's gone afterwards. */
async function wait(seconds: number, host: Host): Promise<void> {
  const { redraw } = host;
  if (redraw === undefined || !hasRoomToDraw(true, host)) {
    const text = `Next in ${seconds} seconds. Think of something else. (Enter: right now)`;
    host.stderr(`${layOut([[text]], host)}\n`);
    return host.pause(seconds * 1000);
  }
  try {
    await host.pause(seconds * 1000, (left) => {
      const time = `${String(left).padStart(2)} s`;
      // The terminal can get narrower meanwhile, and a line that wraps would leave a trail.
      if (!hasRoomToDraw(true, host)) return redraw(`${MARGIN}${time}`);
      const gone = bar((seconds - left) / seconds, 20, "cyan", host);
      redraw(`${MARGIN}${gone}  ${time} · Think of something else. (Enter: right now)`);
    });
  } finally {
    redraw("");
  }
}

async function recall(
  passphrase: string,
  prompt: string,
  tinsel: boolean,
  host: Host,
): Promise<boolean> {
  const say = (line: string) => host.stderr(`${layOut([[line]], host)}\n`);
  for (let left = TRIES - 1; left >= 0; left--) {
    if ((await host.readPassword(prompt)) === passphrase) {
      say(`${done(tinsel, host)}${host.style("green", "That's it.")}`);
      return true;
    }
    if (left > 0) say(`${host.style("yellow", "Not quite.")} Try again.`);
  }
  host.stderr("\n");
  return false;
}
