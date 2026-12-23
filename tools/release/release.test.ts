import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type Manifest, problemsWith } from "./release.ts";

const core = { name: "@passtivus/core", version: "1.2.0" };
const cli = {
  name: "passtivus",
  version: "1.2.0",
  dependencies: { "@passtivus/core": "1.2.0", "something-else": "4.0.0" },
};

describe("problemsWith", () => {
  it("finds nothing wrong when every version is the tag's", () => {
    expect(problemsWith("v1.2.0", [core, cli])).toEqual([]);
  });

  it("knows a version that comes before a release", () => {
    expect(problemsWith("v1.2.0-rc.1", [{ ...core, version: "1.2.0-rc.1" }])).toEqual([]);
  });

  it.each<[string, string, Manifest[], RegExp]>([
    ["a private package", "v1.2.0", [{ ...core, private: true }], /core is still marked "private"/],
    ["another version", "v1.3.0", [core], /core is at 1\.2\.0, not 1\.3\.0/],
    [
      "a package that wants another version of ours",
      "v1.2.0",
      [core, { ...cli, dependencies: { "@passtivus/core": "1.1.0" } }],
      /passtivus wants @passtivus\/core 1\.1\.0, not 1\.2\.0/,
    ],
    ["a range", "v1.2.0", [core, { ...cli, dependencies: { "@passtivus/core": "^1.2.0" } }], /\^1/],
    ["a tag without a version", "vacation", [core], /"vacation" isn't a version tag/],
    ["no tag", "", [core], /"" isn't a version tag/],
    ["a tag with more in it", "v1.2.0;ls", [core], /isn't a version tag/],
  ])("refuses %s", (_, tag, packages, reason) => {
    const problems = problemsWith(tag, packages);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(reason);
  });
});

describe("the workflows", () => {
  const folder = fileURLToPath(new URL("../../.github/workflows/", import.meta.url));

  it.each(readdirSync(folder))("%s uses actions by commit, not by a tag that can move", (file) => {
    const uses = readFileSync(`${folder}${file}`, "utf8").match(/uses: .*/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((each) => !/@[0-9a-f]{40} # v\d/.test(each))).toEqual([]);
  });
});
