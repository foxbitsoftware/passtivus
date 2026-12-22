import { seeded } from "../../core/test/random-sources.ts";
import type { Host } from "../src/host.ts";

/** A host for tests: predictable, and it records everything the CLI does. */
export function fakeHost(overrides: Partial<Host> = {}) {
  const seen = { stdout: "", stderr: "", copied: [] as string[] };
  const host: Host = {
    version: "1.2.3",
    interactive: true,
    now: new Date(2026, 5, 1),
    random: seeded(7),
    stdout: (text) => {
      seen.stdout += text;
    },
    stderr: (text) => {
      seen.stderr += text;
    },
    style: (style, text) => `<${style}>${text}</${style}>`,
    copy: (text) => {
      seen.copied.push(text);
    },
    ...overrides,
  };
  return { host, seen };
}
