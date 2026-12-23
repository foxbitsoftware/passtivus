#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { styleText } from "node:util";
import { fetchLeakedHashes } from "./breaches.ts";
import { run } from "./cli.ts";
import { copyForAWhile } from "./clipboard.ts";
import { readFile } from "./import.ts";
import { download } from "./library/download.ts";
import { EDITION } from "./library/edition.ts";
import { readPassword } from "./password.ts";
import { exitOnBrokenPipe, exitOnceWritten } from "./pipe.ts";
import { homeFolder, settingsFile, settingsPath } from "./settings.ts";
import { dataFolder, makeShelf } from "./shelf.ts";
import { fullScreen, pause, readKey, redrawOn, undisturbed } from "./terminal.ts";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  version: string;
};

const { TERM } = process.env;

const exit = () => process.exit(process.exitCode ?? 0);
exitOnBrokenPipe(process.stdout, exit);
exitOnBrokenPipe(process.stderr, exit);

process.exitCode = await run(process.argv.slice(2), {
  version: pkg.version,
  interactive: process.stdout.isTTY === true,
  // Some terminals inside of others say 0, when nobody told them their size.
  get columns() {
    return process.stdout.columns || 80;
  },
  get rows() {
    return process.stdout.rows || 24;
  },
  keyboard: process.stdin.isTTY === true,
  now: new Date(),
  random: globalThis.crypto,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  // Leaves out the color when stderr isn't a terminal, or with NO_COLOR set.
  style: (style, text) => styleText([style].flat(), text, { stream: process.stderr }),
  redraw: redrawOn(process.stderr, TERM),
  copy: (text) => copyForAWhile(text),
  shelf: makeShelf(dataFolder(process.platform, process.env, homeFolder()), EDITION),
  download: (file, how) => download(file, EDITION.source, how),
  settingsFile: settingsFile(settingsPath(process.platform, process.env, homeFolder())),
  readFile,
  readPassword: (prompt) => readPassword(prompt, process.stdin, process.stderr),
  leakedHashes: (start, signal) => fetchLeakedHashes(start, { signal }),
  readKey: () => readKey(process.stdin),
  pause: (ms, tick) => pause(ms, process.stdin, tick),
  undisturbed: (work) => undisturbed(process.stdin, work),
  fullScreen: (body) => fullScreen(process.stdout, body),
});
await exitOnceWritten([process.stdout, process.stderr], exit);
