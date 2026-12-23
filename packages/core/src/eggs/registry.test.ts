import { describe, expect, it } from "vitest";
import { tierFor } from "../entropy.ts";
import { FESTIVUS_POLE } from "./pole.ts";
import { EGGS, type EggEvent, hatch } from "./registry.ts";

const tinsel = { tinsel: true };
const start = (month: number, day: number, hour = 12): EggEvent => ({
  type: "start",
  now: new Date(2026, month - 1, day, hour),
});
const EVENTS: EggEvent[] = [
  start(7, 1),
  start(12, 23),
  { type: "help" },
  { type: "tinsel-help" },
  { type: "result", tier: "strong" },
  { type: "refused" },
  { type: "explain" },
  { type: "copied" },
  { type: "asked", bits: 100 },
  { type: "credit", episode: "S09E10" },
  { type: "mask" },
  { type: "rerolled", times: 10 },
  { type: "import-export" },
  { type: "library-card" },
  { type: "cancelled" },
  { type: "close-talker" },
  { type: "low-talker" },
  { type: "no-double-dip" },
  { type: "regift" },
  { type: "famous" },
  { type: "grievances" },
  { type: "bosco" },
  { type: "leaked" },
  { type: "festivus" },
  { type: "mistyped" },
];

describe("egg registry", () => {
  it("has every egg planned so far", () => {
    expect(EGGS.map((egg) => egg.id).sort()).toEqual([
      "airing-of-grievances",
      "banner",
      "bosco",
      "close-talker",
      "everybody-knows",
      "feats-of-strength",
      "festivus-day",
      "festivus-miracle",
      "festivus-pole",
      "get-out",
      "giddy-up",
      "library-card",
      "low-talker",
      "moops",
      "no-double-dipping",
      "no-tinsel",
      "out-there",
      "regift",
      "serenity-now",
      "soup-nazi",
      "strength-tiers",
      "thats-gold",
      "vandelay",
      "whats-the-deal",
      "yada-yada",
    ]);
  });

  it("answers every event with exactly one line or drawing", () => {
    for (const event of EVENTS) expect(hatch(event, tinsel)).toHaveLength(1);
  });

  it("gives every egg a way to appear", () => {
    for (const egg of EGGS) {
      expect(
        EVENTS.some((event) => egg.react(event) !== undefined),
        egg.id,
      ).toBe(true);
    }
  });

  it("says nothing at all without tinsel", () => {
    for (const event of EVENTS) expect(hatch(event, { tinsel: false })).toEqual([]);
  });

  it("fits a terminal and has no control characters", () => {
    for (const line of EVENTS.flatMap((event) => hatch(event, tinsel))
      .join("\n")
      .split("\n")) {
      expect(line.length).toBeLessThanOrEqual(80);
      expect(line).not.toMatch(/\p{C}/u);
    }
  });
});

describe("Festivus", () => {
  it("comes on December 23, from midnight to midnight local time", () => {
    for (const hour of [0, 12, 23]) {
      expect(hatch(start(12, 23, hour), tinsel)[0]).toContain("Happy Festivus!");
      expect(hatch(start(12, 23, hour), tinsel)[0]).toContain(FESTIVUS_POLE);
    }
    expect(hatch(start(12, 22, 23), tinsel)[0]).not.toContain("Festivus!");
    expect(hatch(start(12, 24, 0), tinsel)[0]).not.toContain("Festivus!");
    expect(hatch(start(11, 23), tinsel)[0]).not.toContain("Festivus!");
  });
});

describe("banner", () => {
  it("changes daily, not during the day", () => {
    expect(hatch(start(7, 1, 0), tinsel)).toEqual(hatch(start(7, 1, 23), tinsel));
    expect(hatch(start(7, 1), tinsel)).not.toEqual(hatch(start(7, 2), tinsel));
  });
});

describe("eggs that wait for the right moment", () => {
  it.each<[EggEvent, number]>([
    [{ type: "asked", bits: 99.9 }, 0],
    [{ type: "asked", bits: 144 }, 1],
    [{ type: "rerolled", times: 9 }, 0],
    [{ type: "rerolled", times: 11 }, 1],
    [{ type: "credit", episode: "S09E09" }, 0],
    [{ type: "credit", episode: "S09E10" }, 1],
  ])("answer %j with %i lines", (event, count) => {
    expect(hatch(event, tinsel)).toHaveLength(count);
  });
});

describe("strength tiers", () => {
  it.each([
    [23, "Shrinkage"],
    [45, "Yada yada"],
    [72, "Spongeworthy"],
    [90, "Master of your domain"],
  ])("calls %s bits %s", (bits, name) => {
    expect(hatch({ type: "result", tier: tierFor(bits) }, tinsel)).toEqual([name]);
  });

  it("has no name for a refused result", () => {
    expect(hatch({ type: "result", tier: tierFor(12) }, tinsel)).toEqual([]);
  });
});
