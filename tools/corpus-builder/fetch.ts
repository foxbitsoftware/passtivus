/**
 * Downloads the pinned transcripts into corpus/, which git ignores.
 *
 *   npm run corpus:fetch
 */
import { fileURLToPath } from "node:url";
import { ensureSource } from "./download.ts";
import { SOURCE } from "./source.ts";

const corpus = fileURLToPath(new URL("../../corpus/", import.meta.url));
try {
  for (const file of [SOURCE.scripts, SOURCE.episodes]) {
    const how = await ensureSource(corpus, file, SOURCE.baseUrl);
    console.log(`corpus/${file.name}: ${how}, hash matches.`);
  }
} catch (error) {
  console.error(`corpus:fetch failed: ${(error as Error).message}`);
  process.exitCode = 1;
}
