import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMMANDS, run } from "../../packages/cli/src/cli.ts";
import { readLock } from "../../packages/cli/src/library/edition.ts";
import { checkOptionsFor, parseOptions, SHOW_NAMES } from "../../packages/cli/src/options.ts";
import { fakeHost } from "../../packages/cli/test/fake-host.ts";
import { absoluteLinks, anchorsIn, isElsewhere, linksIn } from "./links.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

const README = "README.md";
const MANUAL = "docs/manual.md";
/** Pages that people read, rather than the ones we work with. */
const PAGES = [README, MANUAL, "CONTRIBUTING.md", "SECURITY.md"];
const ALL = [...PAGES, "CLAUDE.md", "docs/corpus-spike.md"];

describe("the names from the show", () => {
  // The first name of each command is the main one. "export" has no other, but `vandelay` does both.
  const commands = [...COMMANDS].filter(
    ([name, command], i, all) =>
      name !== "export" && all.findIndex(([, each]) => each === command) === i,
  );
  const names = [
    ...commands.map(([name]) => `passtivus ${name}`),
    ...Object.keys(SHOW_NAMES).map((name) => `--${name}`),
    "--no-tinsel",
  ];

  it.each([README, MANUAL])("are all in %s", (page) => {
    const text = read(page);
    expect(names.filter((name) => !text.includes(name))).toEqual([]);
    expect(names).toContain("passtivus big-salad");
    expect(names).toContain("--close-talker");
  });
});

describe("the commands that the docs give", () => {
  /** What's typed after "passtivus", wherever it's in code. */
  const typed = (page: string) => {
    const code = read(page).match(/^```.*?^```$|`[^`\n]+`/gms) ?? [];
    return code
      .flatMap((each) => [...each.matchAll(/(?:^`?|[&|$] |npx )passtivus(?=[ `]|$)([^`&|\n]*)/gm)])
      .map(([, rest = ""]) => rest.trim())
      .map((rest) => rest.match(/"[^"]*"|\S+/g)?.map((each) => each.replaceAll('"', "")) ?? []);
  };

  it.each(PAGES)("work: %s", (page) => {
    expect(typed(page)).not.toEqual([]);
    for (const argv of typed(page)) {
      const { values, positionals } = parseOptions(argv);
      const [name = "phrase"] = positionals;
      const command = COMMANDS.get(name);
      expect(command, `passtivus ${argv.join(" ")}`).toBeDefined();
      if (command) expect(() => checkOptionsFor(command, values, name)).not.toThrow();
    }
  });

  it.each(PAGES)("don't need a shell that knows &&: %s", (page) => {
    // The PowerShell that comes with Windows (5.1) refuses the whole line.
    expect(read(page)).not.toContain("&&");
  });

  it("have the strength that the docs say", async () => {
    const rows = [README, MANUAL].flatMap((page) =>
      read(page)
        .split("\n")
        .map((row) => /^\|.*`passtivus([^`]*)`.*?\b(\d+) bits\b/.exec(row))
        .filter((match) => match !== null),
    );
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const [row, rest = "", bits] of rows) {
      const { host, seen } = fakeHost();
      await run([...rest.trim().split(" ").filter(Boolean), "--json"], host);
      const made = JSON.parse(seen.stdout) as { bits: number };
      if (!row.includes("As few") && !row.includes("Whatever")) {
        expect(Math.floor(made.bits), row).toBe(Number(bits));
      } else {
        expect(made.bits, row).toBeGreaterThanOrEqual(Number(bits));
      }
    }
  });
});

describe("the README and the manual", () => {
  it("say how many lines there are", () => {
    const sizes = Object.entries(readLock().lines).filter(([name]) => /^\d+$/.test(name));
    const lines = sizes.reduce((sum, [, { size }]) => sum + size, 0);
    expect(read(README)).toContain(`There are ${lines.toLocaleString("en-US")}.`);
  });

  it("quote the same line from the show, and so does the picture", () => {
    const [, line = "", credit = ""] =
      /^\$ passtivus\n\n(.+ \d\d[^\w\s])\n {2}— (.+)$/m.exec(read(README)) ?? [];
    expect(credit).toMatch(/^\w+, ".+" \(S\d\dE\d\d\)$/);
    expect(read(MANUAL)).toContain(`${line}\n  — ${credit}\n`);
    const picture = read("docs/images/hero.svg").replace(/<[^>]*>/g, "");
    expect(picture).toContain(line);
    expect(picture.replace(/[“”]/g, '"')).toContain(credit);
  });

  it("never say who the man with the catalog is", () => {
    for (const page of [README, MANUAL]) expect(read(page)).not.toMatch(/peterman/i);
  });

  const { version, private: isPrivate = false } = JSON.parse(read("packages/cli/package.json")) as {
    version: string;
    private?: boolean;
  };

  it("warn that it isn't on npm for as long as that's so", () => {
    for (const page of [README, MANUAL]) {
      expect(read(page).includes("**Not on npm yet.**"), page).toBe(isPrivate);
    }
  });

  it("have the right version of the tarballs", () => {
    const versions = [...read(MANUAL).matchAll(/passtivus(?:-[a-z]+)?-(\d\S*)\.tgz/g)];
    expect(versions.map(([, each]) => each)).toEqual([version, version, version]);
  });
});

describe("links", () => {
  it.each(ALL)("lead somewhere: %s", (page) => {
    for (const link of linksIn(read(page)).filter((link) => !isElsewhere(link))) {
      const [file = "", anchor] = link.split("#");
      const path = file === "" ? page : join(dirname(page), file);
      expect(existsSync(join(root, path)), link).toBe(true);
      if (anchor !== undefined) expect(anchorsIn(read(path)), link).toContain(anchor);
    }
  });

  // It's only on the owner's computer, where a link to it would lead somewhere.
  it.each([...PAGES, "packages/core/README.md", "packages/estimate/README.md"])(
    "don't lead to the plan: %s",
    (page) => {
      expect(read(page)).not.toMatch(/\bplan\.md\b/i);
    },
  );

  it("work anywhere in the README's copy on npm", () => {
    const links = linksIn(absoluteLinks(read(README)));
    expect(links.filter((link) => !isElsewhere(link) && !link.startsWith("#"))).toEqual([]);
    expect(links).toContain("https://github.com/foxbitsoftware/passtivus/blob/main/docs/manual.md");
    expect(links).toContain(
      "https://raw.githubusercontent.com/foxbitsoftware/passtivus/main/docs/images/hero.svg",
    );
  });

  it.each([
    ["[here](#there)", "[here](#there)"],
    ["[a](https://example.com/a.md)", "[a](https://example.com/a.md)"],
    ["[b](b.md#c)", "[b](https://github.com/foxbitsoftware/passtivus/blob/main/b.md#c)"],
    ["![d](d.png)", "![d](https://raw.githubusercontent.com/foxbitsoftware/passtivus/main/d.png)"],
    ['<a href="e.md">', '<a href="https://github.com/foxbitsoftware/passtivus/blob/main/e.md">'],
  ])("%s becomes %s", (relative, absolute) => {
    expect(absoluteLinks(relative)).toBe(absolute);
  });
});
