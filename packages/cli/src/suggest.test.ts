import { describe, expect, it } from "vitest";
import { suggest, typoDistance } from "./suggest.ts";

const NAMES = ["words", "gen", "festivus"];

describe("suggest", () => {
  it.each([
    ["wrods", "words"],
    ["word", "words"],
    ["WORDS", "words"],
    ["festivis", "festivus"],
    ["fesitvus", "festivus"],
    ["gne", "gen"],
  ])("takes %s for %s", (typed, meant) => {
    expect(suggest(typed, NAMES)).toBe(meant);
  });

  it.each(["", "help", "phrase", "check", "pools", "end", "serenity"])(
    "leaves %j alone",
    (typed) => {
      expect(suggest(typed, NAMES)).toBeUndefined();
    },
  );
});

describe("typoDistance", () => {
  it.each([
    ["words", "words", 0],
    ["", "gen", 3],
    ["gen", "", 3],
    ["wods", "words", 1], // missing
    ["woords", "words", 1], // extra
    ["wards", "words", 1], // wrong
    ["owrds", "words", 1], // swapped
    ["kitten", "sitting", 3],
  ])("from %j to %j is %i", (a, b, distance) => {
    expect(typoDistance(a, b)).toBe(distance);
  });
});
