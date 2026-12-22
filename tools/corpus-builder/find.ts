/**
 * Finds a line in the transcripts, and prints a pointer to it for config/famous.txt.
 *
 *   npm run corpus:find -- some words from the line
 */
import { fileURLToPath } from "node:url";
import { readConfig } from "./config.ts";
import { readSource } from "./download.ts";
import { findLine, formatPointer } from "./famous.ts";
import { wordsOf } from "./sentences.ts";
import { SOURCE } from "./source.ts";
import { readTranscript } from "./transcript.ts";

const MOST = 20;

try {
  const corpus = fileURLToPath(new URL("../../corpus/", import.meta.url));
  const read = (file: typeof SOURCE.scripts | typeof SOURCE.episodes) =>
    new TextDecoder().decode(readSource(corpus, file));
  const { split, speakers } = readConfig();
  const { speeches } = readTranscript(read(SOURCE.scripts), read(SOURCE.episodes), {
    split,
    renames: speakers,
  });
  const found = findLine(wordsOf(process.argv.slice(2).join(" ")), speeches);
  for (const { pointer, speech } of found.slice(0, MOST)) {
    console.log(`${formatPointer(pointer)}  (${speech.character}, "${speech.episode.title}")`);
  }
  if (found.length > MOST) console.log(`…and ${found.length - MOST} more`);
  if (found.length === 0) {
    console.error("Nobody says that. Usage: npm run corpus:find -- some words from the line");
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`corpus:find failed: ${(error as Error).message}`);
  process.exitCode = 1;
}
