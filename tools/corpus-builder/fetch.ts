/**
 * Downloads the pinned transcripts into corpus/, which git ignores.
 *
 *   npm run corpus:fetch
 */
import { fileURLToPath } from "node:url";
import { SOURCE } from "../../packages/cli/src/library/source.ts";
import { ensureSource } from "./download.ts";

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
