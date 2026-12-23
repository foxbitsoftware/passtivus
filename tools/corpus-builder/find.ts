/**
 * Finds a line in the transcripts, and prints a pointer to it for famous.txt.
 *
 *   npm run corpus:find -- some words from the line
 */
import { fileURLToPath } from "node:url";
import { readLineConfig } from "../../packages/cli/src/library/config.ts";
import { findLine, formatPointer } from "../../packages/cli/src/library/famous.ts";
import { readSpeeches } from "../../packages/cli/src/library/line-files.ts";
import { wordsOf } from "../../packages/cli/src/library/sentences.ts";
import { SOURCE } from "../../packages/cli/src/library/source.ts";
import { readSource } from "./download.ts";

const MOST = 20;

try {
  const corpus = fileURLToPath(new URL("../../corpus/", import.meta.url));
  const read = (file: typeof SOURCE.scripts | typeof SOURCE.episodes) =>
    new TextDecoder().decode(readSource(corpus, file));
  const transcripts = { scripts: read(SOURCE.scripts), episodes: read(SOURCE.episodes) };
  const { speeches } = readSpeeches(transcripts, readLineConfig());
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
