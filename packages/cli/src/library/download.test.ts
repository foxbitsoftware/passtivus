import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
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

  it.each<[string, RequestListener, string]>([
    ["an error", (_, response) => response.writeHead(404).end("Gone"), "with an error (404)"],
    [
      "a redirect",
      (_, response) => response.writeHead(302, { location: "/sign-in" }).end(),
      "couldn't be reached",
    ],
    ["a dropped connection", ({ socket }) => socket.destroy(), "couldn't be reached"],
    ["silence", () => {}, "stopped answering"],
    ["half an answer", (_, response) => response.write("a file"), "stopped answering"],
    ["more than the file", (_, response) => response.end(`${TEXT}.`), "sent something else"],
  ])("fails on %s, and says how to do without", async (_, listener, message) => {
    const source = await serve(listener);
    const asking = download(FILE, source, { patience: 200 });
    await expect(asking).rejects.toThrow(LibraryError);
    await expect(asking).rejects.toThrow(message);
    await expect(asking).rejects.toThrow(SOURCE.page);
    await expect(asking).rejects.toThrow(/: passtivus library-card <folder>$/);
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
    const source = await serve(({ socket }) => {
      socket.on("close", () => closed.resolve());
      stop.abort();
    });
    await expect(download(FILE, source, { signal: stop.signal })).rejects.toThrow(LibraryError);
    await closed.promise;
  });
});
