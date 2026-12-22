#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { styleText } from "node:util";
import { run } from "./cli.ts";
import { copyForAWhile } from "./clipboard.ts";
import { readFile } from "./import.ts";
import { readLineFile } from "./lines.ts";
import { readPassword } from "./password.ts";
import { exitOnBrokenPipe } from "./pipe.ts";
import { settingsFile, settingsPath } from "./settings.ts";
import { fullScreen, pause, readKey } from "./terminal.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  version: string;
};

const exit = () => process.exit(process.exitCode ?? 0);
exitOnBrokenPipe(process.stdout, exit);
exitOnBrokenPipe(process.stderr, exit);

process.exitCode = await run(process.argv.slice(2), {
  version: pkg.version,
  interactive: process.stdout.isTTY === true,
  keyboard: process.stdin.isTTY === true,
  now: new Date(),
  random: globalThis.crypto,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  // Leaves out the color when stderr isn't a terminal, or with NO_COLOR set.
  style: (style, text) => styleText(style, text, { stream: process.stderr }),
  copy: (text) => copyForAWhile(text),
  lineFile: readLineFile,
  settingsFile: settingsFile(settingsPath(process.platform, process.env, homedir())),
  readFile,
  readPassword: (prompt) => readPassword(prompt, process.stdin, process.stderr),
  readKey: () => readKey(process.stdin),
  pause: (ms) => pause(ms, process.stdin),
  fullScreen: (body) => fullScreen(process.stdout, body),
});
