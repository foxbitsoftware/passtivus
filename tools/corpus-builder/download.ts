import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SourceFile } from "./source.ts";

const TIMEOUT_MS = 60_000;

export function sha256(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

/** Reads a source file, and refuses one that isn't exactly the pinned version. */
export function readSource(folder: string, file: SourceFile): Uint8Array {
  const path = join(folder, file.name);
  if (!existsSync(path)) throw new Error(`${path} is missing. Run: npm run corpus:fetch`);
  const content = readFileSync(path);
  verify(file, content);
  return content;
}

/**
 * Makes sure `folder` holds the pinned version of a file. Returns whether it had to
 * be downloaded. A download is checked before it gets its real name, so a broken or
 * tampered one never replaces a good copy.
 */
export async function ensureSource(
  folder: string,
  file: SourceFile,
  baseUrl: string,
  request: typeof fetch = fetch,
): Promise<"downloaded" | "already there"> {
  const path = join(folder, file.name);
  if (existsSync(path) && sha256(readFileSync(path)) === file.sha256) return "already there";

  const url = new URL(file.name, baseUrl);
  const response = await request(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`${url.href} answered ${response.status} ${response.statusText}`.trim());
  }
  const content = new Uint8Array(await response.arrayBuffer());
  verify(file, content);

  mkdirSync(folder, { recursive: true });
  const partial = `${path}.partial`;
  try {
    writeFileSync(partial, content);
    renameSync(partial, path);
  } finally {
    rmSync(partial, { force: true });
  }
  return "downloaded";
}

function verify(file: SourceFile, content: Uint8Array): void {
  const actual = sha256(content);
  if (actual === file.sha256) return;
  throw new Error(
    `${file.name} isn't the pinned version: expected ${file.bytes} bytes with SHA-256 ` +
      `${file.sha256}, got ${content.length} bytes with ${actual}`,
  );
}
