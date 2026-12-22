#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { run } from "./cli.ts";
import { exitOnBrokenPipe } from "./pipe.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  version: string;
};

const exit = () => process.exit(process.exitCode ?? 0);
exitOnBrokenPipe(process.stdout, exit);
exitOnBrokenPipe(process.stderr, exit);

process.exitCode = run(
  process.argv.slice(2),
  {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  },
  pkg.version,
);
