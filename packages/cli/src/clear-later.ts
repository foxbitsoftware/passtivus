/**
 * The helper that clears the clipboard a while after --copy, unless something else has been
 * copied by then. `clearLater` in clipboard.ts starts it, hands it the job over stdin, and
 * waits for it to answer that it has it.
 */
import { text } from "node:stream/consumers";
import { type ClearJob, clearIfUnchanged } from "./clipboard.ts";

const job = JSON.parse(await text(process.stdin)) as ClearJob;
setTimeout(() => clearIfUnchanged(job.text, job.tool), job.seconds * 1000);
// If nobody is listening anymore, there's still something to clear.
process.stdout.on("error", () => {});
process.stdout.write("ready\n");
