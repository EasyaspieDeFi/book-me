import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import {
  BlockedUrlError,
  embeddedIPv4,
  isBlockedAddress,
  parseFetchableUrl,
} from "@/lib/security/ssrf";
import { fetchRemoteImage } from "@/lib/media/fetchRemote";

describe("isBlockedAddress", () => {
  it("allows ordinary public addresses", () => {
    for (const address of ["1.1.1.1", "8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
      expect(isBlockedAddress(address), address).toBe(false);
    }
  });

  it("blocks loopback, private and link-local IPv4", () => {
    for (const address of [
      "127.0.0.1",
      "127.1.2.3",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254", // cloud metadata
      "0.0.0.0", // routes to localhost on Linux
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it("blocks carrier-grade NAT, which is also the Tailscale range", () => {
    expect(isBlockedAddress("100.64.0.1")).toBe(true);
    expect(isBlockedAddress("192.0.2.21")).toBe(true);
    // The neighbouring public space must stay reachable.
    expect(isBlockedAddress("100.63.255.255")).toBe(false);
    expect(isBlockedAddress("100.128.0.0")).toBe(false);
  });

  it("blocks multicast and reserved IPv4", () => {
    expect(isBlockedAddress("224.0.0.1")).toBe(true);
    expect(isBlockedAddress("255.255.255.255")).toBe(true);
  });

  it("blocks IPv6 loopback, unique-local and link-local", () => {
    for (const address of ["::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1"]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it("sees through IPv4 addresses wearing a v6 hat", () => {
    // Each of these is 127.0.0.1 or metadata, spelled to dodge a v6-only check.
    for (const address of [
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:7f00:1", // hex form of 127.0.0.1
      "::ffff:a9fe:a9fe", // hex form of 169.254.169.254
      "2002:7f00:1::", // 6to4 wrapping 127.0.0.1
      "64:ff9b::7f00:1", // NAT64 wrapping 127.0.0.1
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it("still allows public addresses expressed in those forms", () => {
    expect(isBlockedAddress("::ffff:1.1.1.1")).toBe(false);
    expect(isBlockedAddress("64:ff9b::808:808")).toBe(false); // 8.8.8.8
  });

  it("treats anything it cannot parse as blocked", () => {
    for (const address of ["", "localhost", "example.com", "not an ip", "999.999.999.999"]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });
});

describe("embeddedIPv4", () => {
  it("extracts the v4 address from each carrying form", () => {
    expect(embeddedIPv4("::ffff:127.0.0.1")).toBe("127.0.0.1");
    expect(embeddedIPv4("::ffff:7f00:1")).toBe("127.0.0.1");
    expect(embeddedIPv4("2002:7f00:1::")).toBe("127.0.0.1");
    expect(embeddedIPv4("64:ff9b::7f00:1")).toBe("127.0.0.1");
  });

  it("returns null for a v6 address that carries no v4", () => {
    expect(embeddedIPv4("2606:4700:4700::1111")).toBeNull();
    expect(embeddedIPv4("fc00::1")).toBeNull();
  });
});

describe("parseFetchableUrl", () => {
  it("accepts an ordinary image link", () => {
    const url = parseFetchableUrl("https://example.com/photo.jpg");
    expect(url.hostname).toBe("example.com");
  });

  it("trims surrounding whitespace, since this is pasted", () => {
    expect(parseFetchableUrl("  https://example.com/a.jpg \n").pathname).toBe("/a.jpg");
  });

  it("refuses schemes that are not http or https", () => {
    for (const raw of [
      "file:///etc/passwd",
      "ftp://example.com/a.jpg",
      "gopher://example.com/",
      "data:image/png;base64,iVBORw0KGgo=",
    ]) {
      expect(() => parseFetchableUrl(raw), raw).toThrow(BlockedUrlError);
    }
  });

  it("refuses credentials embedded in the URL", () => {
    expect(() => parseFetchableUrl("https://user:pass@example.com/a.jpg")).toThrow(
      /username or password/
    );
    // The classic parser-confusion shape: the real host is the one after @.
    expect(() => parseFetchableUrl("https://example.com@127.0.0.1/a.jpg")).toThrow(BlockedUrlError);
  });

  it("refuses a literal address that is already known-bad", () => {
    for (const raw of [
      "http://127.0.0.1/a.jpg",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1:8080/a.jpg",
      "http://[::1]/a.jpg",
      "http://[::ffff:127.0.0.1]/a.jpg",
    ]) {
      expect(() => parseFetchableUrl(raw), raw).toThrow(BlockedUrlError);
    }
  });

  it("allows a public literal address", () => {
    expect(parseFetchableUrl("https://1.1.1.1/a.jpg").hostname).toBe("1.1.1.1");
  });

  it("rejects nonsense rather than throwing something unhelpful", () => {
    expect(() => parseFetchableUrl("not a url")).toThrow(/doesn't look like a link/);
    expect(() => parseFetchableUrl("")).toThrow(BlockedUrlError);
  });
});

/**
 * The checks above are pure. These bind a real server on loopback and point the
 * real downloader at it, because the thing worth proving is not that the
 * predicate returns true — it is that a request never reaches a private address.
 * A guard that is correct but wired up wrong looks identical from a unit test.
 */
describe("fetchRemoteImage against a live loopback server", () => {
  let server: Server;
  let port = 0;
  let hits = 0;

  beforeAll(async () => {
    server = createServer((_req, res) => {
      hits++;
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    port = typeof address === "object" && address ? address.port : 0;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("serves the fixture when asked directly, so the server itself is sound", async () => {
    // Without this, a guard that blocked everything would pass the tests below
    // while proving nothing.
    const res = await fetch(`http://127.0.0.1:${port}/a.jpg`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });

  it("refuses a literal loopback address", async () => {
    const before = hits;
    await expect(fetchRemoteImage(`http://127.0.0.1:${port}/a.jpg`)).rejects.toThrow(
      BlockedUrlError
    );
    expect(hits, "no request should have been made").toBe(before);
  });

  it("refuses a hostname that resolves to loopback", async () => {
    // The one that matters: "localhost" passes every check that only inspects
    // the URL string. It can only be caught at resolution time.
    const before = hits;
    // Asserted by message, not just "it threw": a bare toThrow() would also be
    // satisfied by ECONNREFUSED, which would mean the request went out and
    // merely failed — the opposite of what this is meant to establish.
    await expect(fetchRemoteImage(`http://localhost:${port}/a.jpg`)).rejects.toThrow(
      /points somewhere private/
    );
    expect(hits, "the pinned lookup should have stopped this").toBe(before);
  });
});
