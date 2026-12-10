/**
 * Cloudflare Worker in front of the static assets. It only sees /media/*
 * (`run_worker_first` in wrangler.jsonc); every other request is served
 * straight from the assets.
 *
 * Video and stills live in an R2 bucket rather than in git, so the repo
 * doesn't accumulate a permanent copy of every re-encode. The path stays
 * `/media/...` in both dev and production — Vite serves the same URLs from
 * `public/media/` locally — so nothing in the app needs to know where the
 * bytes actually come from.
 *
 * Host canonicalisation (hyparhuts.com and www. to hyparhuts.org) is not
 * here: assets are served before the Worker runs, so it would never see a
 * page request. Redirect Rules in the ops repo do it instead.
 *
 * NOT YET DEPLOYED. See plans/ssg-base-update.md for the cutover.
 */

const MEDIA_PREFIX = "/media/";

// Minimal shapes for the bits of the R2 API used here, so this compiles
// without pulling in @cloudflare/workers-types.
type R2Range = { offset?: number; length?: number; suffix?: number };
type R2Object = {
  body?: ReadableStream;
  size: number;
  etag: string;
  httpEtag: string;
  range?: R2Range;
  writeHttpMetadata(headers: Headers): void;
};
type R2Bucket = {
  get(
    key: string,
    options?: { range?: Headers; onlyIf?: Headers },
  ): Promise<R2Object | null>;
  head(key: string): Promise<R2Object | null>;
};

type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  MEDIA: R2Bucket;
};

/**
 * Range support is not optional here: without a 206 the browser cannot seek a
 * video, and Safari refuses to start playback at all.
 */
async function serveMedia(
  request: Request,
  env: Env,
  key: string,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }
  if (!key || key.includes(".."))
    return new Response("Not found", { status: 404 });

  const object = await env.MEDIA.get(key, {
    range: request.headers,
    onlyIf: request.headers,
  });

  if (object === null) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  // Content is immutable per filename; re-encodes get a new name.
  headers.set("cache-control", "public, max-age=31536000, immutable");

  // No body means the conditional request matched — 304, nothing to send.
  if (!object.body) return new Response(null, { status: 304, headers });

  // R2 reports a range even when the request had none (the whole object), so
  // only a request that asked for one gets a 206.
  if (
    request.headers.has("range") &&
    object.range &&
    "offset" in object.range
  ) {
    const offset = object.range.offset ?? 0;
    const length = object.range.length ?? object.size - offset;
    const end = offset + length - 1;
    headers.set("content-range", `bytes ${offset}-${end}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(request.method === "HEAD" ? null : object.body, {
      status: 206,
      headers,
    });
  }

  headers.set("content-length", String(object.size));
  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith(MEDIA_PREFIX)) {
      return serveMedia(
        request,
        env,
        decodeURIComponent(url.pathname.slice(MEDIA_PREFIX.length)),
      );
    }

    return env.ASSETS.fetch(request);
  },
};
