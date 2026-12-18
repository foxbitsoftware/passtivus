import { describe, expect, it } from "vitest";
import {
  checkEmail,
  checkFile,
  DIALOGUE_LINE_LIMIT,
  FIXTURE_DIR,
  MAX_FILE_BYTES,
  MAX_FIXTURE_BYTES,
  mask,
} from "./leaks.ts";

const text = (s: string) => new TextEncoder().encode(s);
const reasons = (path: string, content: Uint8Array) =>
  checkFile(path, content).map((f) => f.reason);

/** Synthetic script lines with made-up speakers. */
const script = (lines: number) =>
  Array.from({ length: lines }, (_, i) => `${i % 2 ? "ALICE" : "Bob"}: line number ${i}`).join(
    "\n",
  );

describe("checkFile: paths", () => {
  it.each([
    "corpus/scripts.csv",
    "corpus/notes.txt",
    "packages/core/data/lines/5.json",
    "packages/web/data/lines/meta.json",
    "data/seinfeld.corpus.json",
    "somewhere/else/scripts.csv",
    "Episode_Info.CSV",
  ])("blocks %s", (path) => {
    expect(reasons(path, text("x"))).not.toEqual([]);
  });

  it.each([
    "PLAN.md",
    "corpus-notes.md",
    "packages/core/data/famous/lines.json",
    "packages/core/src/lines.ts",
    "docs/corpus-spike.md",
  ])("allows %s", (path) => {
    expect(reasons(path, text("hello"))).toEqual([]);
  });
});

describe("checkFile: size", () => {
  it("blocks files over the limit", () => {
    expect(reasons("big.txt", new Uint8Array(MAX_FILE_BYTES + 1))).toEqual([
      "257 KiB is over the 256 KiB limit",
    ]);
    expect(reasons("ok.txt", new Uint8Array(MAX_FILE_BYTES))).toEqual([]);
  });

  it("exempts the lockfile", () => {
    expect(reasons("package-lock.json", new Uint8Array(MAX_FILE_BYTES + 1))).toEqual([]);
  });

  it("holds fixtures to a smaller limit", () => {
    const path = `${FIXTURE_DIR}tiny.txt`;
    expect(reasons(path, new Uint8Array(MAX_FIXTURE_BYTES + 1))).toHaveLength(1);
  });
});

describe("checkFile: contents", () => {
  it("blocks script-like text", () => {
    expect(reasons("notes.txt", text(script(DIALOGUE_LINE_LIMIT)))).toEqual([
      `reads like a script (${DIALOGUE_LINE_LIMIT} "NAME: words" lines)`,
    ]);
  });

  it("allows a few dialogue-like lines", () => {
    expect(reasons("notes.txt", text(script(DIALOGUE_LINE_LIMIT - 1)))).toEqual([]);
  });

  it("blocks a table with Character and Dialogue columns", () => {
    const csv = "id,Character,Dialogue,SEID\n1,ALICE,hi,S01E01\n";
    expect(reasons("export.tsv", text(csv))).toEqual([
      "a table with Character and Dialogue columns",
    ]);
  });

  it("allows synthetic scripts in the fixtures folder", () => {
    expect(reasons(`${FIXTURE_DIR}mini.txt`, text(script(100)))).toEqual([]);
  });

  it("skips content checks for binary files", () => {
    const binary = new Uint8Array([0, ...text(script(100))]);
    expect(reasons("image.png", binary)).toEqual([]);
  });
});

describe("checkEmail", () => {
  it.each([
    "131898574+someone@users.noreply.github.com",
    "someone@users.noreply.github.com",
    "noreply@github.com",
    "  49699333+dependabot[bot]@users.noreply.github.com\n",
  ])("accepts %s", (email) => {
    expect(checkEmail(email)).toBeUndefined();
  });

  it.each(["someone@example.com", "", "noreply@github.com.example.com"])("rejects %j", (email) => {
    expect(checkEmail(email)).toMatch(/not a GitHub no-reply address/);
  });

  it("masks addresses in messages", () => {
    expect(mask("someone@example.com")).toBe("s***@example.com");
    expect(checkEmail("someone@example.com")).not.toContain("someone");
    expect(mask("")).toBe("(no address)");
  });
});
