import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockedUrlError, parseFetchableUrl, publicOnlyLookup } from "@/lib/security/ssrf";

/**
 * Downloads an image from a URL an artist pasted.
 *
 * Deliberately node:http/https rather than fetch. fetch gives no way to control
 * name resolution, and controlling resolution is the entire defence here — see
 * lib/security/ssrf.ts. It also follows redirects internally, which would mean
 * hops two onward are never checked at all.
 *
 * So redirects are followed by hand, and every hop goes through the same
 * parse-and-pin as the first. A redirect to 169.254.169.254 is the standard way
 * past a validator that only inspects the URL the user typed.
 */

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;

export type RemoteImage = { bytes: Buffer; contentType: string; url: string };

export async function fetchRemoteImage(
  raw: string,
  { maxBytes = MAX_IMAGE_BYTES }: { maxBytes?: number } = {}
): Promise<RemoteImage> {
  let url = parseFetchableUrl(raw);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await send(url);

    const status = response.statusCode ?? 0;
    const location = response.headers.location;

    if (status >= 300 && status < 400 && location) {
      response.destroy(); // nothing in a redirect body is wanted
      if (hop === MAX_REDIRECTS) {
        throw new BlockedUrlError("That link redirects too many times.");
      }
      // Resolved against the current URL so a relative Location works, then put
      // through the full check again rather than trusted for being a redirect.
      url = parseFetchableUrl(new URL(location, url).toString());
      continue;
    }

    if (status !== 200) {
      response.destroy();
      throw new BlockedUrlError(
        status === 404 ? "That link doesn't lead to anything." : `That link returned ${status}.`
      );
    }

    const contentType = String(response.headers["content-type"] ?? "").split(";")[0].trim();
    if (!contentType.startsWith("image/")) {
      response.destroy();
      throw new BlockedUrlError(
        contentType ? `That link is ${contentType}, not an image.` : "That link isn't an image."
      );
    }

    // Content-Length is a claim, not a promise. Refusing early on an honest
    // header saves the transfer; the running total below is what enforces it.
    const declared = Number(response.headers["content-length"] ?? 0);
    if (declared > maxBytes) {
      response.destroy();
      throw new BlockedUrlError("That image is too large (20MB max).");
    }

    const bytes = await collect(response, maxBytes);
    return { bytes, contentType, url: url.toString() };
  }

  throw new BlockedUrlError("That link redirects too many times.");
}

function send(url: URL): Promise<IncomingMessage> {
  const call = url.protocol === "https:" ? httpsRequest : httpRequest;

  return new Promise((resolve, reject) => {
    const req = call(
      url,
      {
        method: "GET",
        // The whole point: the connector can only use addresses this approves.
        lookup: publicOnlyLookup,
        headers: {
          // Some CDNs serve a 403 to a request with no Accept.
          accept: "image/*,*/*;q=0.8",
          "user-agent": "book-me/1.0 (+portfolio image import)",
        },
        timeout: TIMEOUT_MS,
      },
      resolve
    );

    req.on("timeout", () => {
      req.destroy(new BlockedUrlError("That link took too long to respond."));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Reads the body, stopping the moment it exceeds the cap. */
function collect(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    response.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        response.destroy();
        reject(new BlockedUrlError("That image is too large (20MB max)."));
        return;
      }
      chunks.push(chunk);
    });
    response.on("end", () => resolve(Buffer.concat(chunks)));
    response.on("error", reject);
  });
}
