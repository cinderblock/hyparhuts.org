/// <reference types="bun" />
/**
 * Copy `public/media/` into wrangler's local R2 bucket, so `bun run preview`
 * serves /media/* the way production does: through worker/index.ts and R2,
 * with range requests, rather than as static assets.
 *
 * Runs before `wrangler dev` in `bun run preview`. A checkout without media
 * (CI, Workers Builds) has nothing to copy, and the local bucket stays empty.
 * Files already copied, by size and modification time, are skipped.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const media = join(root, "public", "media");
// Must match r2_buckets in wrangler.jsonc.
const BUCKET = "hyparhuts-media";
const stampFile = join(root, ".wrangler", "preview-media.json");

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

if (!existsSync(media)) {
  console.log("No public/media/: the local R2 bucket stays as it is.");
  process.exit(0);
}

const stamps: Record<string, string> = existsSync(stampFile)
  ? JSON.parse(readFileSync(stampFile, "utf8"))
  : {};

let copied = 0;
for (const name of readdirSync(media)) {
  const file = join(media, name);
  const stat = statSync(file);
  if (!stat.isFile()) continue;
  const stamp = `${stat.size}:${stat.mtimeMs}`;
  if (stamps[name] === stamp) continue;

  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  const type = TYPES[ext];
  if (!type) throw new Error(`public/media/${name}: unknown content type`);

  const result = Bun.spawnSync(
    [
      process.execPath,
      "x",
      "wrangler",
      "r2",
      "object",
      "put",
      `${BUCKET}/${name}`,
      "--local",
      "--file",
      file,
      "--content-type",
      type,
    ],
    { cwd: root, stdout: "inherit", stderr: "inherit" },
  );
  if (!result.success) {
    throw new Error(`Copying public/media/${name} to local R2 failed`);
  }
  stamps[name] = stamp;
  copied++;
}

mkdirSync(join(root, ".wrangler"), { recursive: true });
writeFileSync(stampFile, JSON.stringify(stamps, null, 2));
console.log(`Local R2: copied ${copied} file(s) from public/media/.`);
