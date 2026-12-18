import { describe, expect, it } from "vitest";
import { EXIT, run } from "./cli.ts";

function capture(argv: string[]) {
  const out = { stdout: "", stderr: "" };
  const code = run(
    argv,
    {
      stdout: (text) => {
        out.stdout += text;
      },
      stderr: (text) => {
        out.stderr += text;
      },
    },
    "1.2.3",
  );
  return { code, ...out };
}

describe("cli", () => {
  it("prints help with no arguments", () => {
    const result = capture([]);
    expect(result.code).toBe(EXIT.ok);
    expect(result.stdout).toContain("Passphrases for the rest of us!");
    expect(result.stderr).toBe("");
  });

  it("prints the version", () => {
    expect(capture(["--version"])).toEqual({ code: EXIT.ok, stdout: "1.2.3\n", stderr: "" });
    expect(capture(["-v"]).stdout).toBe("1.2.3\n");
  });

  it("rejects unknown options as a usage error", () => {
    const result = capture(["--nope"]);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("--nope");
  });

  it("rejects unknown commands as a usage error", () => {
    const result = capture(["serenity"]);
    expect(result.code).toBe(EXIT.usage);
    expect(result.stderr).toContain('unknown command "serenity"');
  });
});
