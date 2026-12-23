import { PassThrough } from "node:stream";
import { SettingsError } from "@passtivus/core";
import { describe, expect, it, vi } from "vitest";
import { CancelledError, onePassword, readPassword } from "./password.ts";

function streams(isTTY: boolean) {
  const input = Object.assign(new PassThrough(), { isTTY });
  const output = new PassThrough();
  let shown = "";
  output.on("data", (chunk) => {
    shown += chunk;
  });
  return { input, output, shown: () => shown };
}

/** What a person types, one key at a time, as a terminal sends it. */
async function typing(...keys: string[]) {
  const { input, output, shown } = streams(true);
  const password = readPassword("Password: ", input, output);
  for (const key of keys) input.write(key);
  return { password: onePassword(await password), shown: shown() };
}

describe("a typed password", () => {
  it("is read without showing any of it", async () => {
    expect(await typing(..."babka", "\r")).toEqual({ password: "babka", shown: "Password: \n" });
  });

  it("can be corrected, pasted and accented", async () => {
    expect((await typing(..."babks", "\x7f", "a\r")).password).toBe("babka");
    expect((await typing("cinnamon babka\r")).password).toBe("cinnamon babka");
    expect((await typing("bäbka\r")).password).toBe("bäbka");
  });

  it("keeps spaces, even at the ends", async () => {
    expect((await typing(" babka \r")).password).toBe(" babka ");
  });

  it.each([
    ["Ctrl+C", "\x03"],
    ["Ctrl+D", "\x04"],
  ])("can be cancelled with %s", async (_, key) => {
    await expect(typing(key)).rejects.toThrow(CancelledError);
  });

  it("can't be empty", async () => {
    await expect(typing("\r")).rejects.toThrow("no password there");
  });

  it.each([
    [["babka\rpez"]],
    [["babka\rpez\r"]],
    [["babka\r\r"]],
    [["babka\r", "pez\r"]], // a long paste comes in pieces
  ])("must be exactly one, when pasted: %j", async (keys) => {
    await expect(typing(...keys)).rejects.toThrow("one password at a time");
  });

  it("can be pasted with the line break after it", async () => {
    expect((await typing("babka\r")).password).toBe("babka");
    expect((await typing("babka\r\n")).password).toBe("babka");
  });

  it("goes on after Ctrl+Z and fg", async () => {
    // Instead of really stopping the test run.
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    try {
      const { input, output, shown } = streams(true);
      const password = readPassword("Password: ", input, output);
      input.write("bab\x1a");
      await vi.waitFor(() => expect(kill).toHaveBeenCalledWith(process.pid, "SIGTSTP"));
      process.emit("SIGCONT");
      input.write("ka\r");
      expect(await password).toBe("babka");
      expect(shown()).toBe("Password: Password: \n");
    } finally {
      kill.mockRestore();
    }
  });
});

describe("a piped password", () => {
  const piping = async (...chunks: (string | Uint8Array)[]) => {
    const { input, output, shown } = streams(false);
    const password = readPassword("Password: ", input, output);
    for (const chunk of chunks) input.write(chunk);
    input.end();
    return { password: onePassword(await password), shown: shown() };
  };

  it("is read whole, without asking for it", async () => {
    expect(await piping("bab", "ka")).toEqual({ password: "babka", shown: "" });
  });

  it.each(["babka\n", "babka\r\n", "\uFEFFbabka"])(
    "leaves out what tools add to it: %j",
    async (text) => {
      expect((await piping(text)).password).toBe("babka");
    },
  );

  it("survives a character split between two chunks", async () => {
    const bytes = new TextEncoder().encode("bäbka");
    expect((await piping(bytes.slice(0, 2), bytes.slice(2))).password).toBe("bäbka");
  });

  it.each([
    ["Latin-1", [0x62, 0xe4, 0x62, 0x6b, 0x61]],
    ["UTF-16", [0xff, 0xfe, 0x62, 0x00, 0x61, 0x00]],
    ["half a character", [0x62, 0x61, 0xc3]],
  ])("is refused in anything but UTF-8, without showing any of it: %s", async (_, bytes) => {
    const problem = await piping(Uint8Array.from(bytes)).catch((error: Error) => error);
    expect(problem).toBeInstanceOf(SettingsError);
    expect(String(problem)).toBe(
      "SettingsError: that password isn't in UTF-8, so not all of it can be read",
    );
  });

  it("must be exactly one", async () => {
    await expect(piping("babka\npez\n")).rejects.toThrow("one password at a time");
    await expect(piping("babka\n\n")).rejects.toThrow("one password at a time");
    await expect(piping("\n")).rejects.toThrow("no password there");
    await expect(piping()).rejects.toThrow("no password there");
  });
});
