import { readdirSync, readFileSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fakeHost } from "../test/fake-host.ts";
import { fetchLeakedHashes, LookupError, timesLeaked } from "./breaches.ts";

/** What everyone knows the hash of "password" to be. */
const START = "5BAA6";
const REST = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
const OTHER = "0018A45C4D1DEF81644B54AB7F969B88D65";

describe("timesLeaked", () => {
  const ask = async (answer: string, password = "password") => {
    const asked: string[] = [];
    const leakedHashes = async (start: string) => {
      asked.push(start);
      return answer;
    };
    return { times: await timesLeaked(password, fakeHost({ leakedHashes }).host), asked };
  };

  it("sends 5 characters of the hash, and finds the rest in the answer", async () => {
    const answer = `${OTHER}:3\r\n${REST}:52256179\r\n${"F".repeat(35)}:1`;
    expect(await ask(answer)).toEqual({ times: 52_256_179, asked: [START] });
    expect((await ask(answer.toLowerCase().replaceAll("\r", ""))).times).toBe(52_256_179);
    expect((await ask(`${answer}\r\n`)).times).toBe(52_256_179);
  });

  it("goes by the exact text, as UTF-8", async () => {
    expect((await ask(`${REST}:9`, "Password")).times).toBe(0);
    // printf 'café' | shasum
    expect((await ask(`${OTHER}:1`, "café")).asked).toEqual(["F424452"].map((h) => h.slice(0, 5)));
  });

  it("says 0 when it isn't there, or is only filler", async () => {
    expect((await ask(`${OTHER}:3`)).times).toBe(0);
    expect((await ask(`${OTHER}:3\r\n${REST}:0`)).times).toBe(0);
  });

  it.each([
    [""],
    ["<!DOCTYPE html><title>Welcome to the hotel Wi-Fi</title>"],
    [`${OTHER}:3\r\nToo many requests`],
    [`${OTHER}`],
    [`${START}${REST}:5`],
  ])("doesn't take %j for a list without it", async (answer) => {
    await expect(ask(answer)).rejects.toThrow(LookupError);
  });
});

describe("fetchLeakedHashes", () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
  });
  async function serve(listener: RequestListener): Promise<string> {
    server = createServer(listener);
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/range/`;
  }

  it("asks for a padded list, and doesn't say who's asking", async () => {
    let seen = "";
    const api = await serve(({ method, url, headers }, response) => {
      seen = JSON.stringify({ method, url, headers }).toLowerCase();
      response.end(`${OTHER}:3`);
    });
    expect(await fetchLeakedHashes(START, { api })).toBe(`${OTHER}:3`);
    expect(JSON.parse(seen)).toMatchObject({
      method: "get",
      url: "/range/5baa6",
      headers: { "add-padding": "true" },
    });
    // It would tell whoever sees the request how the password was made.
    expect(seen).not.toMatch(/passtivus|seinfeld/);
  });

  it.each<[string, RequestListener, string]>([
    ["an error", (_, response) => response.writeHead(503).end("Down"), "with an error (503)"],
    [
      "a redirect",
      (_, response) => response.writeHead(302, { location: "/sign-in" }).end(),
      "couldn't be reached",
    ],
    ["a dropped connection", ({ socket }) => socket.destroy(), "couldn't be reached"],
    ["silence", () => {}, "took too long to answer"],
    [
      "half an answer",
      (_, response) => {
        response.writeHead(200, { "content-length": "999" });
        response.write(`${OTHER}:3`);
      },
      "took too long to answer",
    ],
  ])("fails on %s", async (_, listener, message) => {
    const api = await serve(listener);
    const asking = fetchLeakedHashes(START, { api, patience: 200 });
    await expect(asking).rejects.toThrow(LookupError);
    await expect(asking).rejects.toThrow(message);
  });

  it("stops waiting when nobody needs the answer anymore", async () => {
    const closed = Promise.withResolvers<void>();
    const stop = new AbortController();
    const api = await serve(({ socket }) => {
      socket.on("close", () => closed.resolve());
      stop.abort();
    });
    const asking = fetchLeakedHashes(START, { api, signal: stop.signal });
    await expect(asking).rejects.toThrow(LookupError);
    await closed.promise;
  });

  it("never mentions what was asked in an error", async () => {
    const api = await serve(({ socket }) => socket.destroy());
    const error = await fetchLeakedHashes(START, { api }).catch((reason: Error) => reason);
    expect(String(error)).not.toContain(START);
  });
});

describe("everything else", () => {
  it("has no way to go online, except to get the lines", () => {
    const online = /\bfetch\(|\b(node:)?(https?|http2|net|tls|dgram|dns)["']|WebSocket|EventSource/;
    const packages = join(import.meta.dirname, "..", "..");
    const files = readdirSync(packages, { recursive: true, encoding: "utf8" }).filter(
      (file) => /^\w+[\\/]src[\\/].*\.ts$/.test(file) && !file.endsWith(".test.ts"),
    );
    const found = files.filter((file) => online.test(readFileSync(join(packages, file), "utf8")));
    expect(files.length).toBeGreaterThan(40);
    expect(found.sort()).toEqual([
      join("cli", "src", "breaches.ts"),
      join("cli", "src", "library", "download.ts"),
    ]);
  });
});
