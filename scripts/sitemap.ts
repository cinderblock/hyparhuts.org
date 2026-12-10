/**
 * Emit `sitemap.xml` from the prerendered routes, so it can never drift out of
 * sync with what actually shipped. Runs after `react-router build` (in
 * `bun run build`).
 */

import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../build/client", import.meta.url));
const SITE = "https://hyparhuts.org";

/**
 * Every prerendered `index.html` is one real URL. The not-found page is
 * `404.html`, not an `index.html`, so it never appears.
 */
async function routes(dir: string, prefix = ""): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      // Hashed build output and R2 media, not routes.
      if (entry.name === "assets" || entry.name === "media") continue;
      found.push(
        ...(await routes(join(dir, entry.name), `${prefix}/${entry.name}`)),
      );
    } else if (entry.name === "index.html") {
      found.push(prefix === "" ? "/" : prefix);
    }
  }
  return found;
}

const urls = (await routes(OUT)).sort((a, b) => a.localeCompare(b));

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`),
  "</urlset>",
  "",
].join("\n");

await writeFile(join(OUT, "sitemap.xml"), sitemap, "utf8");
console.log(`Emitted build/client/sitemap.xml with ${urls.length} URL(s)`);
