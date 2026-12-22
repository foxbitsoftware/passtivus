#!/usr/bin/env node

// Corpus spike: measures line pools in The Seinfeld Chronicles transcripts.
// Exploration code that will seed the real corpus builder (Phase 3).
//
// Usage:
//   node tools/corpus-builder/spike.mjs <scripts.csv> <episode_info.csv> <outDir>
//
// Writes compact per-length line pools and stats.json to <outDir>, and prints a summary.

import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const [scriptsPath, episodesPath, outDir] = process.argv.slice(2);
if (!scriptsPath || !episodesPath || !outDir) {
  console.error("usage: spike.mjs <scripts.csv> <episode_info.csv> <outDir>");
  process.exit(1);
}

// The pools are real transcript lines, so they must never land where git can pick them up.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outFromRoot = relative(repoRoot, resolve(outDir));
if (!outFromRoot.startsWith("..") && !isAbsolute(outFromRoot)) {
  console.error(`spike.mjs: ${outDir} is inside the repository. Write the pools outside it.`);
  process.exit(1);
}

// ---------- CSV (RFC 4180: quoted fields, doubled quotes, newlines in quotes) ----------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === "") inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ---------- Episodes ----------
const epRows = parseCsv(readFileSync(episodesPath, "utf8"));
epRows.shift(); // ,Season,EpisodeNo,Title,AirDate,Writers,Director,SEID
const episodes = new Map(); // SEID -> { titles[], season, airDate }
for (const r of epRows) {
  if (r.length < 8) continue;
  const [, season, , title, airDate, , , seid] = r;
  const ep = episodes.get(seid);
  if (ep) ep.titles.push(title);
  else episodes.set(seid, { titles: [title], season, airDate });
}
const sharedSeids = [...episodes].filter(([, e]) => e.titles.length > 1);

// ---------- Scripts ----------
const rows = parseCsv(readFileSync(scriptsPath, "utf8"));
rows.shift(); // ,Character,Dialogue,EpisodeNo,SEID,Season

const stats = {
  rows: 0,
  malformedRows: 0,
  nonDialogueRows: 0,
  emptyDialogue: 0,
  stageDirectionRows: 0,
  unclosedParenRows: 0,
  nonAsciiRows: 0,
  sentences: 0,
  droppedDigits: 0,
};
const linesPerSeid = new Map();
const characterCounts = new Map();
const unknownSeids = new Set();

const ABBREV = /\b(mr|mrs|ms|dr|st|jr|sr|vs|mt|lt|sgt|capt|col|gen|prof|rev|ave|etc)\./gi;

function splitSentences(dialogue) {
  const t = dialogue
    .replace(/\([^)]*\)/g, " ") // stage directions
    .replace(/\[[^\]]*\]/g, " ")
    .replace(ABBREV, "$1");
  return t.split(/[.!?;…]+/);
}

function normalize(s) {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const buckets = new Map(); // wordCount -> Map(text -> { n, seid, character })
const wordFreq = new Map();

for (const r of rows) {
  if (r.length !== 6) {
    if (r.length > 1) stats.malformedRows++;
    continue;
  }
  stats.rows++;
  const [, rawCharacter, dialogue, , seid] = r;
  // "[Setting, Night club]" and "(stage direction, ...)" rows are not dialogue:
  // the CSV split them across the Character and Dialogue columns.
  if (/^\s*[[(]/.test(rawCharacter)) {
    stats.nonDialogueRows++;
    continue;
  }
  const character = rawCharacter
    .replace(/\([^)]*\)?/g, " ") // "JERRY (TO GEORGE)" -> "JERRY"
    .replace(/\s*\+\s*/g, " & ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  characterCounts.set(character, (characterCounts.get(character) ?? 0) + 1);
  linesPerSeid.set(seid, (linesPerSeid.get(seid) ?? 0) + 1);
  if (!episodes.has(seid)) unknownSeids.add(seid);
  if (!dialogue.trim()) {
    stats.emptyDialogue++;
    continue;
  }
  if (/[([]/.test(dialogue)) stats.stageDirectionRows++;
  if ((dialogue.match(/\(/g) ?? []).length !== (dialogue.match(/\)/g) ?? []).length)
    stats.unclosedParenRows++;
  if (/[^\x20-\x7e]/.test(dialogue)) stats.nonAsciiRows++;

  for (const raw of splitSentences(dialogue)) {
    const s = normalize(raw);
    if (!s) continue; // text after the final punctuation mark
    stats.sentences++;
    if (/[0-9]/.test(s)) {
      stats.droppedDigits++;
      continue;
    }
    const words = s.split(" ");
    for (const w of words) wordFreq.set(w, (wordFreq.get(w) ?? 0) + 1);
    const len = words.length;
    let bucket = buckets.get(len);
    if (!bucket) {
      bucket = new Map();
      buckets.set(len, bucket);
    }
    const entry = bucket.get(s);
    if (entry) entry.n++;
    else bucket.set(s, { n: 1, seid, character });
  }
}

// ---------- Famous-line sanity checks ----------
const FAMOUS = [
  "these pretzels are making me thirsty",
  "no soup for you",
  "serenity now",
  "yada yada yada",
  "not that theres anything wrong with that",
  "hello newman",
  "its not a lie if you believe it",
  "giddy up",
  "festivus for the rest of us",
  "i find tinsel distracting",
  "maybe the dingo ate your baby",
  "the sea was angry that day my friends",
  "the jerk store called",
  "theyre real and theyre spectacular",
  "master of my domain",
  "thats gold jerry gold",
  "who are these people",
  "you gotta see the baby",
];
const allSentences = [...buckets.values()].flatMap((b) => [...b.keys()]);
const famous = FAMOUS.map((f) => {
  const exact = buckets.get(f.split(" ").length)?.get(f);
  const containing = allSentences.filter((s) => ` ${s} `.includes(` ${f} `)).length;
  return {
    line: f,
    exactSentence: Boolean(exact),
    saidTimes: exact?.n ?? 0,
    sentencesContaining: containing,
  };
});

// ---------- Pool sizes ----------
const lengths = [...buckets.keys()].sort((a, b) => a - b);
const pool = lengths.map((len) => {
  const b = buckets.get(len);
  let total = 0;
  for (const e of b.values()) total += e.n;
  return { len, total, distinct: b.size, bits: Math.log2(b.size) };
});
const distinctIn = (lo, hi) =>
  pool.filter((p) => p.len >= lo && p.len <= hi).reduce((sum, p) => sum + p.distinct, 0);

// ---------- Compact JSON pools + sizes ----------
const charIndex = new Map();
const epIndex = new Map();
const characters = [];
const episodeTable = [];
const idx = (map, arr, key, value) => {
  if (!map.has(key)) {
    map.set(key, arr.length);
    arr.push(value);
  }
  return map.get(key);
};
mkdirSync(join(outDir, "lines"), { recursive: true });
const sizes = [];
for (const len of lengths) {
  const b = buckets.get(len);
  const lines = [...b.entries()]
    .sort(([a], [z]) => (a < z ? -1 : a > z ? 1 : 0))
    .map(([text, e]) => [
      text,
      idx(epIndex, episodeTable, e.seid, [e.seid, episodes.get(e.seid)?.titles.join(" / ") ?? "?"]),
      idx(charIndex, characters, e.character, e.character),
      e.n,
    ]);
  const json = JSON.stringify(lines);
  writeFileSync(join(outDir, "lines", `${len}.json`), json);
  sizes.push({ len, bytes: Buffer.byteLength(json), gzip: gzipSync(json).length });
}
const metaJson = JSON.stringify({ characters, episodes: episodeTable });
writeFileSync(join(outDir, "meta.json"), metaJson);
const totalBytes = sizes.reduce((s, x) => s + x.bytes, 0) + Buffer.byteLength(metaJson);
const totalGzip = sizes.reduce((s, x) => s + x.gzip, 0) + gzipSync(metaJson).length;

// ---------- Words-mode estimate (dictionary words, 3-9 letters, said >= 3 times) ----------
const dictPath = "/usr/share/dict/words";
const dict = existsSync(dictPath)
  ? new Set(
      readFileSync(dictPath, "utf8")
        .split("\n")
        .map((w) => w.trim().toLowerCase()),
    )
  : null;
const candidates = [...wordFreq].filter(([w, n]) => n >= 3 && /^[a-z]{3,9}$/.test(w));
const inDict = dict ? candidates.filter(([w]) => dict.has(w)).length : null;

// ---------- Sample default phrases ----------
const SYMBOLS = "!@#$%&*?-+";
const five = [...buckets.get(5).entries()];
const title = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const samples = Array.from({ length: 12 }, () => {
  const [text, e] = five[randomInt(five.length)];
  const extras = `${randomInt(10)}${randomInt(10)}${SYMBOLS[randomInt(SYMBOLS.length)]}`;
  const ep = episodes.get(e.seid);
  return {
    phrase: `${text} ${extras}`,
    credit: `${title(e.character)}, "${ep?.titles.join(" / ") ?? "?"}" (${e.seid})${e.n > 1 ? ` · said ${e.n} times` : ""}`,
  };
});

const topRepeated = [...buckets.get(5).entries()]
  .sort((a, b) => b[1].n - a[1].n)
  .slice(0, 10)
  .map(([text, e]) => ({ text, n: e.n }));

const seidCounts = [...linesPerSeid.values()].sort((a, b) => a - b);
const report = {
  source: { scriptsPath, episodesPath },
  episodes: {
    rowsInEpisodeInfo: epRows.filter((r) => r.length >= 8).length,
    distinctSeidsInEpisodeInfo: episodes.size,
    sharedSeids: sharedSeids.map(([seid, e]) => ({ seid, titles: e.titles })),
    distinctSeidsInScripts: linesPerSeid.size,
    seidsInScriptsMissingFromInfo: [...unknownSeids],
    seidsInInfoWithoutLines: [...episodes.keys()].filter((s) => !linesPerSeid.has(s)),
    linesPerEpisode: {
      min: seidCounts[0],
      median: seidCounts[Math.floor(seidCounts.length / 2)],
      max: seidCounts.at(-1),
    },
    smallestEpisodes: [...linesPerSeid].sort((a, b) => a[1] - b[1]).slice(0, 5),
    largestEpisodes: [...linesPerSeid].sort((a, b) => b[1] - a[1]).slice(0, 5),
  },
  stats,
  characters: {
    distinct: characterCounts.size,
    top: [...characterCounts].sort((a, b) => b[1] - a[1]).slice(0, 12),
    oddNames: [...characterCounts.keys()].filter((c) => /[^A-Z .'-]/.test(c)).slice(0, 25),
  },
  pool,
  ranges: {
    "4-6": { distinct: distinctIn(4, 6), bits: Math.log2(distinctIn(4, 6)) },
    "3-8": { distinct: distinctIn(3, 8), bits: Math.log2(distinctIn(3, 8)) },
  },
  sizes: { perLength: sizes, totalBytes, totalGzip },
  wordsMode: { candidatesFreq3Len3to9: candidates.length, inSystemDictionary: inDict },
  famous,
  topRepeated5: topRepeated,
  samples,
};
writeFileSync(join(outDir, "stats.json"), JSON.stringify(report, null, 2));

// ---------- Summary ----------
const fmt = (n) => n.toLocaleString("en-US");
console.log(
  `rows ${fmt(stats.rows)} · sentences ${fmt(stats.sentences)} · dropped (digits) ${fmt(stats.droppedDigits)}`,
);
console.log("len  occurrences  distinct  bits");
for (const p of pool.filter((p) => p.len <= 12))
  console.log(
    `${String(p.len).padStart(3)}  ${fmt(p.total).padStart(11)}  ${fmt(p.distinct).padStart(8)}  ${p.bits.toFixed(1)}`,
  );
console.log(`total size ${fmt(totalBytes)} B, gzip ${fmt(totalGzip)} B`);
console.log(`stats written to ${join(outDir, "stats.json")}`);
