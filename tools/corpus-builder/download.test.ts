import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../../packages/cli/src/library/source.ts";
import { ensureSource, readSource } from "./download.ts";

const CONTENT = "a file about nothing\n";
const FILE = { name: "nothing.csv", bytes: CONTENT.length, sha256: sha256(CONTENT) };
const BASE = "https://example.test/pinned/";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "passtivus-fetch-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const answering = (body: string, init?: ResponseInit) =>
  vi.fn<typeof fetch>(async () => new Response(body, init));
const onDisk = () => readFileSync(join(folder, FILE.name), "utf8");

describe("ensureSource", () => {
  it("downloads a missing file from the pinned address", async () => {
    const request = answering(CONTENT);
    expect(await ensureSource(folder, FILE, BASE, request)).toBe("downloaded");
    expect(String(request.mock.calls[0]?.[0])).toBe("https://example.test/pinned/nothing.csv");
    expect(onDisk()).toBe(CONTENT);
  });

  it("doesn't download again when the file already matches", async () => {
    writeFileSync(join(folder, FILE.name), CONTENT);
    const request = answering(CONTENT);
    expect(await ensureSource(folder, FILE, BASE, request)).toBe("already there");
    expect(request).not.toHaveBeenCalled();
  });

  it("replaces a copy that doesn't match", async () => {
    writeFileSync(join(folder, FILE.name), "something else");
    expect(await ensureSource(folder, FILE, BASE, answering(CONTENT))).toBe("downloaded");
    expect(onDisk()).toBe(CONTENT);
  });

  it("refuses a download with the wrong hash, and leaves nothing behind", async () => {
    const download = ensureSource(folder, FILE, BASE, answering("tampered"));
    await expect(download).rejects.toThrow(/isn't the pinned version/);
    expect(readdirSync(folder)).toEqual([]);
  });

  it("reports an error page as an error", async () => {
    const download = ensureSource(folder, FILE, BASE, answering("gone", { status: 404 }));
    await expect(download).rejects.toThrow(/nothing\.csv answered 404/);
  });
});

describe("readSource", () => {
  it("reads the pinned version", () => {
    writeFileSync(join(folder, FILE.name), CONTENT);
    expect(new TextDecoder().decode(readSource(folder, FILE))).toBe(CONTENT);
  });

  it("says how to get a missing file", () => {
    expect(() => readSource(folder, FILE)).toThrow(/npm run corpus:fetch/);
  });

  it("refuses a changed file", () => {
    writeFileSync(join(folder, FILE.name), `${CONTENT}extra`);
    expect(() => readSource(folder, FILE)).toThrow(/isn't the pinned version/);
  });
});
