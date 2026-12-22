import { SettingsError } from "@passtivus/core";
import type { Host } from "./host.ts";
import { onePassword } from "./password.ts";

/** How long to wait before each round, in seconds. Forgetting a little is what helps. */
const WAITS = [0, 5, 15, 30, 60];
const TRIES = 3;

/** The rehearse command: practice typing a passphrase from memory. Nothing is stored. */
export async function rehearseCommand(host: Host): Promise<void> {
  if (!host.keyboard) throw new SettingsError("rehearse needs a terminal to type in");
  const passphrase = onePassword(
    await host.readPassword("Passphrase to practice (it stays hidden): "),
  );
  host.stderr(`${await rehearse(passphrase, host)}\n`);
}

/** Asks for it a few times, further and further apart. Returns how that went. */
export async function rehearse(passphrase: string, host: Host): Promise<string> {
  host.stderr(
    `You'll type it ${WAITS.length} times in about 2 minutes, without seeing it. Nothing is saved.\n\n`,
  );
  for (const [round, seconds] of WAITS.entries()) {
    if (seconds > 0) {
      host.stderr(`Next in ${seconds} seconds. Think of something else. (Enter: right now)\n`);
      await host.pause(seconds * 1000);
    }
    if (!(await recall(passphrase, `From memory, ${round + 1} of ${WAITS.length}: `, host))) {
      return `That's ${TRIES} misses in a row. Have another look at it, then start over.`;
    }
  }
  return `That's ${WAITS.length} out of ${WAITS.length}. It's yours now.`;
}

async function recall(passphrase: string, prompt: string, host: Host): Promise<boolean> {
  for (let left = TRIES - 1; left >= 0; left--) {
    if ((await host.readPassword(prompt)) === passphrase) {
      host.stderr(`${host.style("green", "That's it.")}\n`);
      return true;
    }
    if (left > 0) host.stderr(`${host.style("yellow", "Not quite.")} Try again.\n`);
  }
  return false;
}
