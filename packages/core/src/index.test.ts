import { describe, expect, it } from "vitest";
import { SUBTITLE, TAGLINE } from "./index.ts";

describe("core", () => {
  it("exports the taglines", () => {
    expect(TAGLINE).toBe("Passphrases for the rest of us!");
    expect(SUBTITLE).toBe("A passphrase generator about nothing.");
  });
});
