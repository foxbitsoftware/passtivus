import { stripVTControlCharacters, styleText } from "node:util";
import { type ExtrasOptions, planWords, tierFor, wholeBits } from "@passtivus/core";
import { describe, expect, it } from "vitest";
import { seeded } from "../../core/test/random-sources.ts";
import { fakeHost, marked, tags } from "../test/fake-host.ts";
import type { Host } from "./host.ts";
import {
  badge,
  fill,
  keyHints,
  layOut,
  meter,
  page,
  paintPassphrase,
  poster,
  rowsOf,
  withCommand,
  wordmark,
  wrap,
} from "./look.ts";

const { host } = fakeHost();
const colored: Host = { ...host, style: marked };

describe("paintPassphrase", () => {
  /** Everything it paints as random, in order. */
  function painted(passphrase: string, separator: string) {
    const extras: string[] = [];
    const text = paintPassphrase(passphrase, separator, {
      ...host,
      style: (style, part) => {
        if ([style].flat().includes("magenta")) extras.push(part);
        else expect(part).toMatch(/^[A-Za-z]+$/);
        return part;
      },
    });
    return { text, extras: extras.join("") };
  }

  it.each<[string, string, string]>([
    ["nobody irons a wetsuit twice 49@", " ", "49@"],
    ["wetsuit-gnome-iron", "-", ""],
    ["wetsuit-4-gnome---iron-?", "-", "4-?"], // the second one is a "-"
    ["WetsuitGnome7Iron", "", "7"],
    ["1!007wetsuit007007007iron", "007", "1!007"],
  ])("finds what's random in %j", (passphrase, separator, extras) => {
    expect(painted(passphrase, separator)).toEqual({ text: passphrase, extras });
  });

  it("never changes one, and finds every digit and symbol, whatever the settings", () => {
    const random = seeded(11);
    const recipes: ExtrasOptions[] = [
      {},
      { digits: 2, symbols: 1 },
      { digits: 3, symbols: 4, place: "random" },
      { digits: 1, symbols: 3, symbolSet: "-!", place: "random" },
    ];
    for (const separator of ["-", " ", "", "--", ". ", "007", "»"]) {
      for (const extras of recipes) {
        const { generate } = planWords({ ...extras, separator, words: 4, force: true });
        const count = (extras.digits ?? 0) + (extras.symbols ?? 0);
        for (let i = 0; i < 50; i++) {
          const passphrase = generate(random);
          const { text, extras: found } = painted(passphrase, separator);
          expect(text).toBe(passphrase);
          expect(found).toHaveLength(count);
        }
      }
    }
  });

  it("changes nothing even if it's wrong about the separator", () => {
    for (const separator of ["", "-", "-----------------"]) {
      const text = paintPassphrase("4-wetsuit-!-iron", separator, colored);
      expect(stripVTControlCharacters(text)).toBe("4-wetsuit-!-iron");
    }
  });
});

describe("meter", () => {
  const cells = (bits: number) => {
    const text = meter(bits, host);
    return text.split("█").length - 1 + (text.includes("▌") ? 0.5 : 0);
  };

  it("never shows more than there is, or 2 bits less", () => {
    for (let bits = 0; bits <= 100; bits += 0.25) {
      expect(cells(bits) * 4).toBeLessThanOrEqual(bits);
      expect(cells(bits) * 4).toBeGreaterThan(bits - 2);
      expect(meter(bits, host)).toMatch(/^[█▌░]{5}( [█▌░]{5}){4}$/);
    }
    expect(meter(500, host)).toBe(meter(100, host));
    expect(cells(100)).toBe(25);
  });

  it("starts a new group with each tier", () => {
    for (const bits of [20, 40, 60, 80]) {
      expect(tierFor(bits)).not.toBe(tierFor(bits - 0.01));
      expect(meter(bits, host).split(" ").indexOf("░░░░░")).toBe(bits / 20);
    }
  });

  it("has the color of the tier", () => {
    expect(tags(meter(wholeBits(22.05), colored))).toBe(
      "<yellow>█████</yellow> <yellow>▌</yellow><dim>░░░░</dim> " +
        Array(3).fill("<dim>░░░░░</dim>").join(" "),
    );
    expect(tags(meter(72, colored))).toContain("<green>");
    expect(tags(meter(12, colored))).toContain("<red>");
  });
});

describe("wrap", () => {
  it("breaks between words, and leaves short lines alone", () => {
    expect(wrap("nobody irons a wetsuit twice", 15)).toEqual(["nobody irons a", "wetsuit twice"]);
    expect(wrap("nobody irons a wetsuit twice", 28)).toEqual(["nobody irons a wetsuit twice"]);
    expect(wrap("", 10)).toEqual([""]);
  });

  it("lines up what follows a mark, and keeps long words whole", () => {
    expect(wrap("✗ It's short, and weak.", 14)).toEqual(["✗ It's short,", "  and weak."]);
    expect(wrap("Saved in /a/very/long/path", 12)).toEqual(["Saved in", "/a/very/long/path"]);
    expect(wrap("/a/very/long/path", 5)).toEqual(["/a/very/long/path"]);
  });

  it("doesn't count what isn't seen", () => {
    const red = styleText("red", "wetsuit", { validateStream: false });
    expect(wrap(`iron ${red} twice`, 18)).toEqual([`iron ${red} twice`]);
  });
});

describe("the layout", () => {
  const sections = [["one", "two"], [], ["three"]];

  it("puts room around and between what belongs together", () => {
    expect(layOut(sections, host)).toBe("  one\n  two\n\n  three\n");
    expect(page(sections, host)).toBe("\n  one\n  two\n\n  three\n\n");
  });

  it("has no margin in a pipe, and doesn't wrap there", () => {
    const pipe = { ...host, interactive: false, columns: 10 };
    expect(page([...sections, ["nobody irons a wetsuit"]], pipe)).toBe(
      "one\ntwo\n\nthree\n\nnobody irons a wetsuit\n",
    );
  });

  it("wraps to the terminal, or to 80 columns", () => {
    const line = "wetsuit ".repeat(30).trim();
    for (const [columns, most] of [
      [40, 40],
      [200, 80],
    ] as const) {
      const lengths = page([[line]], { ...host, columns })
        .split("\n")
        .map(({ length }) => length);
      expect(Math.max(...lengths)).toBeLessThanOrEqual(most);
      expect(Math.max(...lengths)).toBeGreaterThan(most - 10);
    }
  });
});

describe("the small things", () => {
  it("counts the rows that text takes, the cursor's included", () => {
    const at = (columns: number, text: string) => rowsOf(text, { ...host, columns });
    expect(at(10, "")).toBe(1);
    expect(at(10, "one\n\ntwo\n")).toBe(4);
    expect(at(10, `${"x".repeat(10)}\n${"x".repeat(11)}`)).toBe(3);
    expect(at(10, marked(["bold", "red"], "wetsuit"))).toBe(1);
  });

  it("fills half a cell at a time, rounded down", () => {
    expect([0, 0.4, 0.5, 1, 2.9, -3].map(fill)).toEqual(["", "", "▌", "█", "██▌", ""]);
  });

  it("makes keys look like keys, or uses colons", () => {
    const keys = [
      ["c", "copy"],
      ["q", "quit"],
    ] as const;
    expect(keyHints(keys, host)).toBe("c: copy · q: quit");
    const hints = tags(keyHints(keys, colored));
    expect(hints.replaceAll("\u00a0", " ")).toBe(
      "<inverse> c </inverse> copy  <inverse> q </inverse> quit",
    );
    // A line only breaks between two of them.
    expect(wrap(keyHints(keys, colored), 10)).toHaveLength(2);
  });

  it("points out a command to use next", () => {
    expect(tags(withCommand("To see who, use: passtivus bookman", colored))).toBe(
      "To see who, use: <cyan>passtivus bookman</cyan>",
    );
    expect(withCommand("passtivus knows", colored)).toBe("passtivus knows");
  });

  it("puts what the pole says next to it", () => {
    expect(poster("Serenity now.", colored).map(tags)).toEqual(["<dim>Serenity now.</dim>"]);
    expect(poster("||\n||\n||\n====\n\nHappy Festivus! It's here.", host)).toEqual([
      "||",
      "||      Happy Festivus!",
      "||      It's here.",
      "====",
    ]);
  });

  it("has a wordmark that lines up, with nothing after it", () => {
    const lines = wordmark(host);
    expect(new Set(lines.map((line) => line.search(/[║╩]/)))).toEqual(new Set([21]));
    for (const line of lines) expect(line).toBe(line.trimEnd());
    expect(badge(host)).toContain("PASSTIVUS");
  });
});
