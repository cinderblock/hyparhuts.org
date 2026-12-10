# hyparhuts.org

The website for [HyparHuts](https://hyparhuts.org) — temporary panel shelters
descended from the hexayurt, with the tape taken out.

Design files and the original writeup live in
[cinderblock/HyparHut](https://github.com/cinderblock/HyparHut).

## Stack

Built from [cinderblock/ssg-base](https://github.com/cinderblock/ssg-base):
React 19 + React Router 8, Vite 8, TypeScript 7, Bun, Playwright, oxfmt +
lefthook, vite-imagetools. Fully prerendered, and served by Cloudflare Workers
static assets with a small Worker script for `/media/*`.

## Getting started

```sh
bun install
bun run dev
```

| Script              | Description                                                  |
| ------------------- | ------------------------------------------------------------ |
| `bun run dev`       | Dev server on :5173, with the feedback layer                 |
| `bun run build`     | Prerender to `build/client`, write the sitemap, check it     |
| `bun run preview`   | Serve the build on :4173 as Cloudflare does (`wrangler dev`) |
| `bun run deploy`    | Deploy the build to Cloudflare by hand (`wrangler deploy`)   |
| `bun run test`      | Playwright, against a fresh build (not the dev server)       |
| `bun run typecheck` | `react-router typegen && tsc`                                |
| `bun run fmt`       | Format with oxfmt                                            |
| `bun run media`     | Re-encode `public/media/` from the original footage          |

## Structure

```
app/
  root.tsx                  HTML shell; mounts the dev feedback layer
  routes.ts                 Route table
  routes/home.tsx           The single scroll narrative
  routes/404.tsx            Not found
  content/chapters.ts       The seven ideas — prose lives here, not in JSX
  components/               ChapterSection, MediaSlot, VideoFigure, Picture
  dev/feedback/             Dev-only feedback overlay (never shipped)
  styles/global.css         Everything visual
dev/feedback-plugin.ts      Dev-only server side of the feedback layer
worker/index.ts             Cloudflare Worker: serves /media/* from R2
public/_headers             Response headers (security)
scripts/sitemap.ts          Writes sitemap.xml from the prerendered pages
scripts/check-build.ts      Checks 404.html and every page's images
scripts/preview-media.ts    Copies public/media/ into the local R2 bucket
plans/                      Working notes; start with hyparhuts-site.md
```

Site copy is data in `app/content/chapters.ts` rather than markup, so the
prose can be edited without touching layout.

## The dev feedback layer

`bun run dev` mounts an overlay that only exists in development. It exists so
review comments can be left on the page itself and picked up directly:

- **Click the Feedback button** (or `Ctrl`/`Cmd`+`I`), then click any element.
- **Or select text** — a "Comment on selection" bubble appears.
- Type, then `Ctrl`/`Cmd`+`Enter`. `Esc` cancels.

Comments append to `feedback/feedback.jsonl` (gitignored), one JSON object per
line. Each records the route, a CSS selector, the anchored element's text, and
the viewport size.

To mark one handled, append a resolve record:

```jsonc
{ "type": "resolve", "id": "fb_…", "ts": "…", "note": "shortened the hook" }
```

The page is tailing that file, so the pin clears in the browser immediately —
no reload.

Two deliberate properties, because the point is to edit the site while someone
is still typing into it:

- **Append-only, both directions.** Neither side ever rewrites the file, so
  concurrent writes can't clobber each other.
- **Drafts live in `sessionStorage`.** An in-progress comment survives Fast
  Refresh and a full page reload, so an edit landing mid-sentence doesn't eat
  it. Pins re-anchor by selector, falling back to matching the element's text.

None of it reaches production: the overlay is behind `import.meta.env.DEV`
inside a dynamic import, which folds to `null` at build time. A Playwright test
asserts the built output contains no `[data-feedback-ui]`.

## Media

The 2014 build timelapse is in, as a click-to-play section. Everything else is
still a placeholder: `MediaSlot` renders a labelled box naming the asset each
position wants, so it stays obvious what is missing.

Web-ready video and stills live in the `hyparhuts-media` R2 bucket, not in git:
`public/media/` is gitignored, and `bun run media` regenerates it from the
original footage (12–29 GB ProRes files on LAN shares). Pages refer to them as
`/media/<name>`; Vite serves `public/media/` in dev, and the Worker serves the
bucket in production. See `plans/media.md` for the inventory and the ffmpeg
recipes.

Other raster images go in `app/` and are shown with `<Picture>` from a
`?picture` import, which builds AVIF and WebP at several widths (see
ssg-base's README, "Images"). `bun run build` fails on any other raster image,
and on an `<img>` without `width` and `height`.

## Deployment

**Not deployed yet.** hyparhuts.org and hyparhuts.com still redirect to the
HyparHuts Facebook page, and nothing builds or deploys this repo. The cutover
(ops changes, then connecting Workers Builds) is written up in
`plans/ssg-base-update.md`.

Once connected, it follows ssg-base: **Workers Builds** builds every push from
git, `master` deploys to production, and other branches get a
[Preview](https://developers.cloudflare.com/workers/previews/) on
`workers.dev`. The GitHub Actions workflow (`.github/workflows/ci.yml`) only
checks the code (format, types, build, and tests) and deploys nothing.

`wrangler.jsonc` describes the Worker:

- Static assets from `build/client`, with `not_found_handling: "404-page"`
  (unknown paths get `404.html` with a 404 status) and
  `html_handling: "drop-trailing-slash"`.
- `worker/index.ts` handles `/media/*` only (`run_worker_first`), from the
  `hyparhuts-media` R2 bucket, with range requests. Everything else is served
  straight from the assets, without running the script.
- `workers_dev: false` and `preview_urls: true`: production only on the custom
  domain, Previews on `workers.dev`. Previews bind the same bucket.

The ops repo ([`cinderblock/ops`](https://github.com/cinderblock/ops)) owns the
Worker, its custom domain, the bucket, and the redirects: `hyparhuts.com` and
any `www.` host go to bare `hyparhuts.org` with Redirect Rules, so the Worker
never has to.

`public/_headers` sets the security headers. Don't add a year-long
`immutable` cache for `/assets/`: a `_headers` rule also applies to the 404
for a missing file there, which a page can hit just after a deploy, and the
browser would keep that 404. The default (`max-age=0, must-revalidate` with
an ETag) costs one 304 per asset per visit instead. `public/.assetsignore`
keeps a local `public/media/` out of the upload.

### Preview locally

```sh
bun run build
bun run preview
```

`wrangler dev` on port 4173 (set in `wrangler.jsonc`), with the Worker, the
headers, and a local R2 bucket that `scripts/preview-media.ts` fills from
`public/media/`. Playwright runs against it; its `hosting` project checks the
statuses, headers, redirects, and `/media/` route. If the port fails with
"Address already in use" on Windows, Hyper-V may have reserved it (check with
`netsh int ipv4 show excludedportrange protocol=tcp`).

## Line endings

Files are LF on disk, even on Windows with `core.autocrlf=true`: oxfmt enforces
LF, so `.gitattributes` checks files out with LF.
