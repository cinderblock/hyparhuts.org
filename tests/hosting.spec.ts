import { existsSync, readdirSync } from "node:fs";
import { test, expect } from "@playwright/test";

// The built site as Workers static assets serves it (`bun run preview`, which
// is `wrangler dev` with wrangler.jsonc, worker/index.ts, and public/_headers).

/** `scripts/preview-media.ts` copies these into the local R2 bucket. */
const LOCAL_MEDIA = existsSync("public/media")
  ? readdirSync("public/media")
  : [];

test("serves the home page with the security headers", async ({ request }) => {
  const response = await request.get("/");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["strict-transport-security"]).toMatch(/^max-age=\d+/);
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("answers an unknown path with the not-found page and a 404", async ({
  request,
}) => {
  for (const path of ["/nonexistent-page", "/deep/nonexistent-page"]) {
    // As a browser navigation, which never reaches the Worker script.
    const response = await request.get(path, {
      headers: { "sec-fetch-mode": "navigate", accept: "text/html" },
    });
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).toContain("Folded flat");
  }
});

test("revalidates assets, so a missing one's 404 isn't kept", async ({
  request,
}) => {
  // public/_headers explains why /assets/ isn't cached as immutable.
  const html = await (await request.get("/")).text();
  const asset = html.match(/\/assets\/[^"]+\.js/)?.[0];
  expect(asset).toBeDefined();
  const found = await request.get(asset!);
  expect(found.status()).toBe(200);
  expect(found.headers()["cache-control"]).toContain("max-age=0");
  const etag = found.headers()["etag"];
  expect(etag).toBeTruthy();
  const revalidated = await request.get(asset!, {
    headers: { "If-None-Match": etag! },
  });
  expect(revalidated.status()).toBe(304);

  const missing = await request.get("/assets/does-not-exist.js");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["cache-control"]).not.toContain("immutable");
  expect(missing.headers()["cache-control"]).toContain("max-age=0");
});

test("redirects to URLs without .html or a trailing slash", async ({
  request,
}) => {
  const response = await request.get("/index.html", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(new URL(response.headers()["location"]!, "http://x").pathname).toBe(
    "/",
  );
});

test("doesn't serve its own config files", async ({ request }) => {
  for (const path of ["/_headers", "/.assetsignore"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test.describe("/media/", () => {
  test("goes to the Worker, even when opened in a tab", async ({ request }) => {
    // Without run_worker_first, a navigation to a file that isn't an asset
    // gets the site's 404 page, and the Worker never looks in R2.
    const response = await request.get("/media/nonexistent.png", {
      headers: { "sec-fetch-mode": "navigate", accept: "text/html" },
    });
    expect(response.status()).toBe(404);
    expect(await response.text()).toBe("Not found");
  });

  test("serves a byte range from R2", async ({ request }) => {
    const name = LOCAL_MEDIA.find((n) => n.endsWith(".mp4"));
    test.skip(!name, "no local public/media — nothing in the local bucket");

    // Browsers can't seek a video without 206s, and Safari won't play one.
    const response = await request.get(`/media/${name}`, {
      headers: { range: "bytes=0-99" },
    });
    expect(response.status()).toBe(206);
    expect(response.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
    expect(response.headers()["content-type"]).toBe("video/mp4");
    expect((await response.body()).length).toBe(100);

    // And without a Range header, the whole file with a 200, not a 206.
    const whole = await request.head(`/media/${name}`);
    expect(whole.status()).toBe(200);
    expect(whole.headers()["content-range"]).toBeUndefined();
  });
});
