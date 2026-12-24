import { describe, expect, it } from "vitest";
import {
  checkEmail,
  checkFile,
  checkIdentity,
  DIALOGUE_LINE_LIMIT,
  decodeText,
  FIXTURE_DIR,
  isOwnersRemote,
  MAX_FILE_BYTES,
  MAX_FIXTURE_BYTES,
  mask,
  readIdent,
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
    "lines/5.json",
    "tools/corpus-builder/out/lines/12.json",
    "data/seinfeld.corpus.json",
    "somewhere/else/scripts.csv",
    "Episode_Info.CSV",
  ])("blocks %s", (path) => {
    expect(reasons(path, text("x"))).not.toEqual([]);
  });

  it.each([
    "README.md",
    "corpus-notes.md",
    "packages/core/data/famous/lines.json",
    "packages/core/src/lines.ts",
    "docs/lines/notes.json",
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
      `reads like a script (${DIALOGUE_LINE_LIMIT} dialogue lines)`,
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

  it("blocks transcript CSV rows without a header", () => {
    const rows = Array.from(
      { length: DIALOGUE_LINE_LIMIT },
      (_, i) => `${i},ALICE,"made-up line ${i}",1.0,S01E01,1`,
    ).join("\n");
    expect(reasons("rows.csv", text(rows))).toEqual([
      `reads like a script (${DIALOGUE_LINE_LIMIT} dialogue lines)`,
    ]);
  });

  it("allows ordinary CSV data", () => {
    const rows = Array.from({ length: 100 }, (_, i) => `${i},Alice,Smith,${i * 2}`).join("\n");
    expect(reasons("people.csv", text(rows))).toEqual([]);
  });

  it("blocks generated line pools wherever they are", () => {
    const pool = JSON.stringify([
      ["made up words here", 3, 1, 2],
      ["more made up words", 7, 0, 1],
    ]);
    expect(reasons("out/pool.json", text(pool))).toEqual([
      "looks like a generated line pool ([text, episode, ...] entries)",
    ]);
    expect(reasons("data.json", text(JSON.stringify([[1, 2, 3, 4]])))).toEqual([]);
  });

  it("checks UTF-16 text instead of treating it as binary", () => {
    const utf16le = (s: string, bom: boolean) => {
      const bytes = new Uint8Array((bom ? 2 : 0) + s.length * 2);
      if (bom) bytes.set([0xff, 0xfe]);
      for (let i = 0; i < s.length; i++) bytes[(bom ? 2 : 0) + i * 2] = s.charCodeAt(i);
      return bytes;
    };
    const expected = [`reads like a script (${DIALOGUE_LINE_LIMIT} dialogue lines)`];
    expect(reasons("bom.txt", utf16le(script(DIALOGUE_LINE_LIMIT), true))).toEqual(expected);
    expect(reasons("nobom.txt", utf16le(script(DIALOGUE_LINE_LIMIT), false))).toEqual(expected);
  });

  it("allows synthetic scripts in the fixtures folder", () => {
    expect(reasons(`${FIXTURE_DIR}mini.txt`, text(script(100)))).toEqual([]);
  });

  it("skips content checks for binary files", () => {
    const binary = new Uint8Array([0, ...text(script(100))]);
    expect(reasons("image.png", binary)).toEqual([]);
  });
});

describe("decodeText", () => {
  it("decodes UTF-8 and both UTF-16 byte orders", () => {
    expect(decodeText(text("hi there"))).toBe("hi there");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0]))).toBe("hi");
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0, 0x68, 0, 0x69]))).toBe("hi");
    expect(decodeText(new Uint8Array([0, 0x68, 0, 0x65, 0, 0x6c, 0, 0x6c, 0, 0x6f]))).toBe("hello");
  });

  it("returns undefined for binary data", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
    expect(decodeText(png)).toBeUndefined();
  });
});

describe("checkIdentity", () => {
  const reasonFor = (name: string, email: string) => checkIdentity({ name, email });

  it.each([
    "131898574+someone@users.noreply.github.com",
    "someone@users.noreply.github.com",
    "noreply@github.com",
    "  131898574+Someone@users.noreply.github.com\n",
  ])("accepts %s for the owner", (email) => {
    expect(reasonFor("foxbitsoftware", email)).toBeUndefined();
  });

  it.each(["someone@example.com", "", "noreply@github.com.example.com"])(
    "rejects %j for the owner",
    (email) => {
      expect(reasonFor("foxbitsoftware", email)).toMatch(/not a GitHub no-reply address/);
    },
  );

  it.each(["FoxbitSoftware", "Foxbit Software", " foxbit-software "])(
    "knows the owner as %j",
    (name) => {
      expect(reasonFor(name, "someone@example.com")).toMatch(/not a GitHub no-reply address/);
    },
  );

  it.each(["Someone", "foxbitsoftware fan", ""])("leaves the choice to %j", (name) => {
    expect(reasonFor(name, "someone@example.com")).toBeUndefined();
  });

  it("masks addresses in messages", () => {
    expect(mask("someone@example.com")).toBe("s***@example.com");
    expect(reasonFor("foxbitsoftware", "someone@example.com")).not.toContain("someone");
    expect(mask("")).toBe("(no address)");
  });
});

describe("checkEmail", () => {
  it("wants a no-reply address, whatever the name is", () => {
    expect(checkEmail("131898574+someone@users.noreply.github.com")).toBeUndefined();
    expect(checkEmail("someone@example.com")).toMatch(/not a GitHub no-reply address/);
  });
});

describe("isOwnersRemote", () => {
  it.each([
    "https://github.com/foxbitsoftware/passtivus.git",
    "https://github.com/FoxbitSoftware/passtivus/",
    "git@github.com:foxbitsoftware/passtivus.git\n",
    "git@github-work:foxbitsoftware/passtivus.git",
    "ssh://git@github.com/foxbitsoftware/passtivus",
  ])("knows %j", (url) => {
    expect(isOwnersRemote(url)).toBe(true);
  });

  it.each([
    "https://github.com/someone/passtivus.git",
    "git@github.com:not-foxbitsoftware/passtivus.git",
    "https://github.com/foxbitsoftware/passtivus-notes.git",
    "../passtivus",
    "",
  ])("leaves %j alone", (url) => {
    expect(isOwnersRemote(url)).toBe(false);
  });
});

describe("readIdent", () => {
  it.each([
    ["Some One <someone@example.com> 1766000000 -0500", "Some One", "someone@example.com"],
    ["A <b> Weird <x@example.com> 1 +0000", "A <b> Weird", "x@example.com"],
    ["Some One <someone@example.com>", "Some One", "someone@example.com"],
    ["Some One <>", "Some One", ""],
    ["no address here", "", ""],
  ])("reads %j", (ident, name, email) => {
    expect(readIdent(ident)).toEqual({ name, email });
  });
});
