import { execFile } from "node:child_process";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { download, LibraryError } from "./download.ts";
import { SOURCE, sha256 } from "./source.ts";

const TEXT = "a file about nothing, with a café in it\n";
const FILE = { name: "nothing.csv", bytes: Buffer.byteLength(TEXT), sha256: sha256(TEXT) };

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

async function serve(listener: RequestListener) {
  server = createServer(listener);
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { ...SOURCE, baseUrl: `http://127.0.0.1:${port}/pinned/` };
}

/** Runs something in a process of its own, because Node reads the proxy's settings when it starts. */
async function runBehind(proxy: string, script: string) {
  const settings = { HTTP_PROXY: proxy, http_proxy: proxy, NO_PROXY: "", no_proxy: "" };
  const env = { ...process.env, ...settings, NODE_USE_ENV_PROXY: "1" };
  const args = ["--input-type=module", "--eval", script];
  return (await promisify(execFile)(process.execPath, args, { env, timeout: 10_000 })).stdout;
}

describe("download", () => {
  it("gets the file, and says how far along it is", async () => {
    let seen = "";
    const source = await serve(({ method, url, headers }, response) => {
      seen = JSON.stringify({ method, url, headers }).toLowerCase();
      response.write(Buffer.from(TEXT).subarray(0, 35)); // half way through the "é"
      setTimeout(() => response.end(Buffer.from(TEXT).subarray(35)), 20);
    });
    let bytes = 0;
    const tell = (more: number) => {
      bytes += more;
    };
    expect(await download(FILE, source, { tell })).toBe(TEXT);
    expect(bytes).toBe(FILE.bytes);
    expect(JSON.parse(seen)).toMatchObject({ method: "get", url: "/pinned/nothing.csv" });
    expect(seen).not.toContain("passtivus");
  });

  it.each([1, 2])("takes a compressed one on try %i, and counts what's in it", async (tries) => {
    let asked = 0;
    const source = await serve(({ headers, socket }, response) => {
      if (++asked < tries) {
        socket.destroy();
        return;
      }
      expect(headers["accept-encoding"]).toContain("gzip");
      response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(TEXT));
    });
    let bytes = 0;
    const tell = (more: number) => {
      bytes += more;
    };
    expect(await download(FILE, source, { tell })).toBe(TEXT);
    expect(bytes).toBe(FILE.bytes);
  });

  it.each<[string, RequestListener, string]>([
    ["an error", (_, response) => response.writeHead(404).end("Gone"), "with an error (404)"],
    [
      "a redirect",
      (_, response) => response.writeHead(302, { location: "/sign-in" }).end(),
      "with an error (302)",
    ],
    ["more than the file", (_, response) => response.end(`${TEXT}.`), "sent something else"],
  ])("fails on %s at once, and says how to do without", async (_, listener, message) => {
    let asked = 0;
    const source = await serve((request, response) => {
      asked++;
      listener(request, response);
    });
    const asking = download(FILE, source, { patience: 200 });
    await expect(asking).rejects.toThrow(LibraryError);
    await expect(asking).rejects.toThrow(message);
    await expect(asking).rejects.toThrow(SOURCE.page);
    await expect(asking).rejects.toThrow(/: passtivus library-card <folder>$/);
    await expect(asking).rejects.not.toThrow("Try again");
    expect(asked).toBe(1);
  });

  const half: RequestListener = (_, response) => {
    response.writeHead(200, { "content-encoding": "gzip" });
    response.write(gzipSync(TEXT).subarray(0, 30));
  };
  const passing: [string, RequestListener, string][] = [
    ["a dropped connection", ({ socket }) => socket.destroy(), "couldn't be reached (ECONNRESET)"],
    ["silence", () => {}, "stopped answering"],
    ["half an answer", (_, response) => response.write("a file"), "stopped answering"],
    ["half a compressed one", half, "stopped answering"],
    ["a busy server", (_, response) => response.writeHead(503).end(), "with an error (503)"],
  ];

  it.each(passing)("tries again after %s, on another connection", async (_, listener) => {
    const connections = new Set<unknown>();
    const source = await serve((request, response) => {
      connections.add(request.socket);
      if (connections.size === 1) listener(request, response);
      else response.end(TEXT);
    });
    let bytes = 0;
    const tell = (more: number) => {
      bytes += more;
    };
    expect(await download(FILE, source, { tell, patience: 400 })).toBe(TEXT);
    expect(connections.size).toBe(2);
    expect(bytes).toBe(FILE.bytes); // the first try doesn't count
  });

  it("never tries again on a connection that another file has used", async () => {
    const seen: string[] = [];
    const connections = new Map<unknown, number>();
    const source = await serve(({ url = "", socket }, response) => {
      const used = connections.get(socket) ?? connections.size + 1;
      connections.set(socket, used);
      seen.push(`${url.slice(-5, -4)}${used}`);
      const first = seen.filter((one) => one.startsWith(url.slice(-5, -4))).length === 1;
      if (!first) response.end(TEXT);
      // The second try for b is long done when a has to start over.
      else setTimeout(() => socket.destroy(), url.endsWith("b.csv") ? 0 : 100);
    });
    const both = ["a.csv", "b.csv"].map((name) => download({ ...FILE, name }, source));
    expect(await Promise.all(both)).toEqual([TEXT, TEXT]);
    expect(seen.map((one) => one[0]).sort()).toEqual(["a", "a", "b", "b"]);
    expect(connections.size, seen.join(" ")).toBe(4);
  });

  it.each(passing)("gives up when it's %s again, and says what to do", async (_, listener, why) => {
    let asked = 0;
    const source = await serve((request, response) => {
      asked++;
      listener(request, response);
    });
    const asking = download(FILE, source, { patience: 200 });
    await expect(asking).rejects.toThrow(LibraryError);
    await expect(asking).rejects.toThrow(why);
    await expect(asking).rejects.toThrow("\nTry again in a moment: passtivus library-card\n");
    await expect(asking).rejects.toThrow(SOURCE.page);
    await expect(asking).rejects.toThrow(/: passtivus library-card <folder>$/);
    expect(asked).toBe(2);
  });

  it("goes through the proxy that NODE_USE_ENV_PROXY turns on", async () => {
    const asked: string[] = [];
    const proxy = await serve(({ url = "" }, response) => {
      asked.push(url);
      response.end(TEXT);
    });
    // Node 24 wants a tunnel, and Node 26 just asks. What comes through the tunnel is for us too.
    server?.on("connect", (_, socket) => {
      socket.write("HTTP/1.1 200 OK\r\n\r\n");
      server?.emit("connection", socket);
    });
    const source = { ...SOURCE, baseUrl: "http://nowhere.invalid/" };
    // Before Node 24.5, only fetch goes by that setting. An agent of its own makes http the same.
    const script = `
      import http from "node:http";
      http.globalAgent = new http.Agent();
      import { download } from ${JSON.stringify(new URL("./download.ts", import.meta.url).href)};
      const [file, source] = ${JSON.stringify([FILE, source])};
      process.stdout.write(await download(file, source));`;
    expect(await runBehind(new URL(proxy.baseUrl).origin, script)).toBe(TEXT);
    expect(asked).toEqual([expect.stringMatching(/\/nothing\.csv$/)]);
  });

  it("waits longer than that for a slow one, as long as it keeps coming", async () => {
    const pieces = TEXT.match(/.{1,8}/gsu) as string[];
    const source = await serve(async (_, response) => {
      for (const piece of pieces) {
        response.write(piece);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      response.end();
    });
    expect(await download(FILE, source, { patience: 200 })).toBe(TEXT);
  });

  it("stops when nobody needs the file anymore", async () => {
    const closed = Promise.withResolvers<void>();
    const stop = new AbortController();
    let asked = 0;
    const source = await serve(({ socket }) => {
      asked++;
      socket.on("close", () => closed.resolve());
      stop.abort();
    });
    await expect(download(FILE, source, { signal: stop.signal })).rejects.toThrow(LibraryError);
    await closed.promise;
    expect(asked).toBe(1);
  });
});
