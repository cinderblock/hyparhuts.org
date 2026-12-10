# Bring hyparhuts.org up to date with ssg-base

## Goal

Adopt what fits from ssg-base master `c1faa1f` (template modernisation, image
optimisation, Workers static assets hosting), adapting or skipping what clashes
with this site's own customisations. Requested by Cameron on 2026-12-10, via
another T3 thread.

## Environment

- Worktree `C:\Users\camer\.t3\worktrees\hyparhuts.org\ssg-base-update-9a5593a7ef88c988`,
  branch `ssg-base-update`, from local `master` (`a4feb2a`).
- Template, read only: `C:\Users\camer\git\Personal Projects\ssg-base`
  (`c1faa1f`), plans `template-modernization.md`, `image-optimisation.md`,
  `workers-static-assets.md`.
- ops, read only: `C:\Users\camer\git\Personal Projects\ops`,
  `cloudflare/config/projects/hyparhuts.yaml`.
- Repo is public (`cinderblock/hyparhuts.org`). Nothing business-related here.
- Heavy commands go through `~/.srm/bin/srmctl run`; the queue was long
  (a dozen sibling sites updating at once).

## Is it built from ssg-base?

Yes. The first commit, `e11f99c` "Scaffold from cinderblock/ssg-base", is a
pristine copy of the template, and the stack, scripts and layout still match it.

## How it deploys today

It doesn't. Nothing deploys this repo:

- CI (`.github/workflows/ci.yml`) checks only.
- `wrangler.jsonc` + `worker/index.ts` described a Worker (assets plus a script
  for host canonicalisation and `/media/*` from R2), never deployed. There is
  no Workers Builds connection and no deploy step anywhere.
- In ops, `hyparhuts.yaml` gives `hyparhuts.org` and `hyparhuts.com` only
  `external: A` and `proxies: '*.hyparhuts.<tld>'`; both currently 301 to
  `https://www.facebook.com/HyparHuts` (the uptime worker's config expects
  that). No `worker:` or `pages:` block, so it is not on Pages.

So merging this branch to `master` can't break anything live: nothing builds
from `master` until Workers Builds is connected (cutover step 5 below).

## Decisions (adopt / adapt / skip)

### Template modernisation

- **Adopt: `.gitattributes` `* text=auto eol=lf`** (`b6a9582`). A Windows
  checkout was CRLF; oxfmt enforces LF.
- **Adopt: latest dependencies** (`4bd6615`): React Router 8.5, React 19.3,
  Vite 8.4, TypeScript 7, Playwright 1.65, oxfmt 0.82, plus the template's new
  vite-imagetools, wrangler, and @types/bun. Newer than the template's pins
  where newer exists. No source changes needed beyond one oxfmt reflow.
- **Adapt: the real 404** (`cf1caf5`). The site already had a static 404, done
  differently: an explicit `prerender: ["/", "/404"]`, a concrete `/404`
  route next to the catch-all, and `scripts/postbuild.ts` copying
  `404/index.html` to `404.html`. Switched to the template's way:
  `getStaticPaths()` plus `/404` rendered by the `"*"` route, moved to
  `404.html` in `buildEnd`. One route instead of two, and new routes get
  prerendered without editing a list. Kept the site's custom 404 page
  ("Folded flat") and its sitemap: `postbuild.ts` became `scripts/sitemap.ts`
  (sitemap only, paths from `import.meta.url`).
- **Adopt: `scripts/check-build.ts`** after `react-router build` (`cf1caf5`),
  adapted for R2 media (see Images).
- **Adapt: CI checks only** (already true). Now runs
  `--project=chromium --project=hosting` and uploads the Playwright report on
  failure, like the template. Dropped the separate Build step and the build
  artifact upload: Playwright's web server runs `bun run build` (including
  `check-build.ts`) first, and Workers Builds will produce the deploy.
- **Adopt: oxfmt** (already there; config identical to the template's).
- **Adapt: fixed the Vite 8 warning** about the extensionless
  `./dev/feedback-plugin` import in `vite.config.ts` (`5ee70b8`), which the
  template doesn't have (it has no local config imports).
- **Skip: icons and social meta** (`scripts/icons.ts`, `app/site.ts`
  `pageMeta()`, single `favicon.svg`, generated PNGs). The site has its own
  light/dark favicons, its own `og.png`, and its own Open Graph/Twitter meta
  with tests. Adopting them means new artwork, not a template sync. Worth
  doing later: `theme-color`, `apple-touch-icon`, and a canonical link, which
  the site lacks. (Open question 2.)
- **Skip: running browser tests against the dev server.** The template moved
  them to `bun run dev` on 5173; this site deliberately tests the build
  (asserting the feedback overlay doesn't ship) and keeps 5173 free.

### Image optimisation

- **Adopt: the pipeline** (`?picture` preset in `vite.config.ts`,
  `app/images.d.ts`, `app/components/Picture.tsx`, the global `img` rule,
  `resolve.tsconfigPaths`) and the component tests in `tests/picture.spec.ts`.
  Without it, `check-build.ts` rejects any raster added to `app/` and has
  nothing to point at.
- **Adapt: the build check allows `/media/`.** The two stills on the page
  (`hypar-geometry`, `roof-cut-plan`) are R2 media: encoded by `bun run media`
  as WebP (~30 kB) with a PNG fallback, kept out of git on purpose
  (plans/media.md). They already have width and height, which the check still
  enforces.
- **Not switched to `<Picture>`**: neither still needs it for the check, and
  at ~30 kB WebP and ~1,100 px wide, AVIF and extra widths wouldn't clearly
  help. Moving them would also put derived media back in git, which
  plans/media.md decided against. (Open question 1.)
- **Skip: the home page example** (`app/images/social-card.png`).

### Hosting: Workers static assets

The site already targeted Workers static assets, with a Worker script, so this
is an adapt of the template's assets-only setup:

- **Adopt** from the template's `wrangler.jsonc`: `html_handling:
  "drop-trailing-slash"`, `workers_dev: false`, `preview_urls: true`,
  `previews`, `dev` on `0.0.0.0:4173`, `compatibility_date` 2026-12-09.
- **Adapt: keep the Worker script, for `/media/*` only.** Assets are served
  before a Worker script runs, and a _navigation_ that matches no asset gets
  the 404 page without the script running at all (Cloudflare docs, "Worker
  script" routing). So the old Worker's host canonicalisation never ran for a
  page, and the roof plan's "open full size" link (`/media/roof-cut-plan.png`,
  a navigation) would have got "Folded flat" instead of the drawing. Fixed
  with `run_worker_first: ["/media/*"]`, and `public/.assetsignore` keeps a
  local `public/media/` out of the upload so R2 is the only source.
- **Adapt: host canonicalisation moves to ops** (`www: redirect` and
  `redirects:`, the way empyreangate.org does it). Rejected
  `run_worker_first: true` (keep it in the Worker): it would run and bill the
  script on every page request to do what a zone Redirect Rule does free.
- **Adapt: `previews` lists the R2 bucket again**: bindings aren't inherited
  by `previews` (wrangler's config schema). Previews read the production
  bucket; the Worker only reads.
- **Adopt: `public/_headers`** as is: security headers only. ssg-base
  `18c40d7` (2026-12-10) dropped its `immutable` rule for `/assets/*`,
  because `_headers` rules also apply to a missing asset's 404, which the
  browser would then keep for a year. Assets revalidate with an ETag
  instead. The `/media/*` year-long cache in `worker/index.ts` is unaffected:
  the Worker sets it only on a found object, never on its 404.
- **Adopt: `bun run preview` = `wrangler dev`**, plus `bun run deploy`.
  **Adapt:** `scripts/preview-media.ts` first copies `public/media/` into
  wrangler's local R2 bucket, so the preview serves media through the Worker
  like production, and the existing media tests keep working.
- **Adapt: the `hosting` Playwright project** (`tests/hosting.spec.ts`): the
  template's checks, with this site's 404 text, navigation headers on the 404
  check, and two `/media/` checks (a navigation reaches the Worker; a range
  request gets a 206 from R2 when local media exists).
- **Adopt: the README Deployment section**, rewritten for this site, with the
  stale bits fixed (it said media were committed and named a nonexistent
  `scripts/emit-404.ts`).

## Cutover (not done; needs Cameron, one step at a time)

Nothing here has been applied. Order matters: the Worker and bucket must exist
before Workers Builds deploys, and the domain moves last.

1. **ops: provision the bucket and the Worker, without the domain yet.** So the
   first deploy can be checked on a Preview before the domain moves. Add to
   `cloudflare/config/projects/hyparhuts.yaml`:

   ```yaml
   # Web-ready video and stills for hyparhuts.org (cinderblock/hyparhuts.org,
   # plans/media.md), served by the hyparhuts Worker's /media/* route. Bound as
   # MEDIA in that repo's wrangler.jsonc.
   - r2: hyparhuts-media
   ```

   The Worker itself can't be provisioned without a domain in this schema
   (`worker:` sits under a `domain:` entry), so it comes with step 4.
   Alternative: do steps 1 and 4 together in one ops change.

2. **Upload the media** to the bucket from noook, where `public/media/` is
   (`scripts/media.ts` mentions a `scripts/media-upload.ts` that doesn't exist):

   ```sh
   for f in public/media/*; do bunx wrangler r2 object put "hyparhuts-media/$(basename "$f")" --remote --file "$f"; done
   ```

   (Content types: add `--content-type` per extension, as
   `scripts/preview-media.ts` does.)

3. **Find where the Facebook redirect lives.** It isn't in ops config: both
   domains have only an externally managed apex `A` record. Either the `A`
   points at a host that redirects, or there's a Redirect Rule or Page Rule
   made in the dashboard. It has to go when the domain moves.

4. **ops: the domain change.** In `cloudflare/config/projects/hyparhuts.yaml`:

   ```diff
    - domain: hyparhuts.com
   -  external: A
   -  proxies: '*.hyparhuts.com'
      google/site-verification: va6JW2rwkL5HPxfFV-ty5WO_NHqlz0O_kjC3OfLagJo
      dkim:
        ...

    - domain: hyparhuts.org
   -  external: A
   -  proxies: '*.hyparhuts.org'
   +  worker:
   +    name: hyparhuts
   +    external: true
   +    provision: true
   +  www: redirect
   +  redirects:
   +    - hyparhuts.com
   +    - www.hyparhuts.com
   +  ssl:
   +    mode: strict
   +    always_use_https: true
      google/site-verification: 2P1rhuvrnrAgc2BRlWmQVwZmUdA8GAFl9WzlW-pp4A4
      dkim:
        ...
   ```

   - Dropping `external: A` lets sync remove the old apex `A` records, which
     would otherwise block the Worker's custom domain on hyparhuts.org.
     `redirects:` puts a proxied `AAAA 100::` stub on hyparhuts.com and
     www.hyparhuts.com instead.
   - Dropping the `*.` wildcard CNAMEs: with them, any `foo.hyparhuts.org`
     points at an apex that is now a Worker custom domain. Keep them only if
     something uses a subdomain.
   - The header comment (`# hyparhuts.com, hyparhuts.org`) should say what
     empyreangate.yaml's does: .org is the site, .com and www redirect.
   - Uptime (`cloudflare/workers/uptime/src/config.ts`, lines ~239–251), in
     the same change:

     ```diff

     ```

   - // hyparhuts.com/.org apex + www all 301 to the HyparHuts Facebook page
   - {
   -      host: 'hyparhuts.com',
   -      https: { url: '/', redirect: 'https://www.facebook.com/HyparHuts' },
   -      www: { redirect: 'https://www.facebook.com/HyparHuts' },
   -      labels: ['cloud'],
   - },
   - {
   -      host: 'hyparhuts.org',
   -      https: { url: '/', redirect: 'https://www.facebook.com/HyparHuts' },
   -      www: { redirect: 'https://www.facebook.com/HyparHuts' },
   -      labels: ['cloud'],
   - },
   * // hyparhuts.org is the site (Workers static assets); .com and www 301 to it
   * {
   *      host: 'hyparhuts.com',
   *      https: { url: '/', redirect: 'https://hyparhuts.org/' },
   *      www: { redirect: 'https://hyparhuts.org/' },
   *      labels: ['cloud'],
   * },
   * { host: 'hyparhuts.org', https: '/', www: { redirect: 'https://hyparhuts.org/' }, labels: ['cloud'] },

   ```

   and remove the hyparhuts line from `cloudflare/workers/uptime/TODO.md`.
   - Run ops' sync as a dry run first and check it lists exactly these.

   ```

5. **Connect Workers Builds** (dashboard; after step 4 creates the Worker).
   First, give the Cloudflare Workers and Pages GitHub app access to
   `hyparhuts.org`: https://github.com/settings/installations, **Configure**
   on Cloudflare Workers and Pages, then **All repositories** or add it under
   **Only select repositories**. Then open
   https://dash.cloudflare.com/c5987fbfdbb396ef3121459c26125cc0/workers/services/view/hyparhuts/production/settings,
   **Build**, then **Connect**:

   | Setting                                        | Value                                                                 |
   | ---------------------------------------------- | --------------------------------------------------------------------- |
   | Git account                                    | `cinderblock`                                                         |
   | Repository                                     | `hyparhuts.org`                                                       |
   | Production branch                              | `master`                                                              |
   | Disable builds                                 | off                                                                   |
   | Build command                                  | `bun run build`                                                       |
   | Deploy command                                 | `bunx wrangler deploy`                                                |
   | Previews Base tab: Builds for Preview branches | on                                                                    |
   | Previews Base tab: Preview command             | `bunx wrangler preview`                                               |
   | Advanced: Path (root directory)                | `/`                                                                   |
   | Advanced: API token (dropdown)                 | the account's existing Workers Builds token (the one other sites use) |
   | Advanced: Variables                            | none                                                                  |
   | Advanced: Build caching                        | on                                                                    |

   Connecting doesn't build. The next push to `master` does, so merge this
   branch (or push any commit) after connecting.

6. **Verify**: `https://hyparhuts.org/` 200 with the `_headers` headers;
   `/nope` 404 with "Folded flat"; `/media/build-full.h264.mp4` with
   `Range: bytes=0-99` gives 206; `/media/roof-cut-plan.png` opened in a tab
   shows the drawing; `hyparhuts.com`, `www.hyparhuts.com`, and
   `www.hyparhuts.org` 301 to `https://hyparhuts.org/` (path kept).

Order note: between steps 4 and the first successful build, hyparhuts.org
would serve a provisioned-but-empty Worker (503). To avoid that, connect
Workers Builds and deploy (step 5) before the `external: A` removal reaches the
zone, or accept a few minutes of 503 on a site nobody visits yet.

## Progress

- [x] Confirm the site is built from ssg-base.
- [x] Find how it deploys (it doesn't).
- [x] `.gitattributes` (`b6a9582`).
- [x] Dependencies (`4bd6615`), Vite config import (`5ee70b8`).
- [x] 404 + `check-build.ts` + sitemap (`cf1caf5`).
- [x] Image pipeline (`c05fad5`).
- [x] Hosting, CI, README, Worker range fix (`6cc8f12`).
- [x] Checks: fmt:check, typecheck, build (with `check-build.ts`), and
      Playwright: 136/136 in chromium, firefox, webkit, and hosting with the
      real media copied into `public/media/` (served through local R2), then
      the CI set (`--project=chromium --project=hosting`) without media.
      `wrangler deploy --dry-run` reads the build, ignores `media/`, and lists
      the MEDIA and ASSETS bindings.
- [ ] Push and merge: Cameron's call. Merging deploys nothing (see above).

## Findings / gotchas

- Assets win over the Worker script, and navigations that miss never reach
  it (see Hosting). The old `worker/index.ts` canonicalisation was dead code
  in production.
- `wrangler.jsonc` `previews` doesn't inherit bindings; list them again.
- A fresh worktree was CRLF; after adding `.gitattributes`,
  `git checkout-index -f` didn't rewrite the files. Deleting the tracked files
  and running `git checkout-index -a` did, then `git add -u` to clear stale
  stat info (no content change).
- `scripts/media.ts` refers to `scripts/media-upload.ts`, which doesn't exist.
- **The Worker answered every plain media GET with a 206.** R2's
  `object.range` is set even when the request had no `Range` header (it covers
  the whole object), and the Worker took that as a partial response. Found by
  the first test run through `wrangler dev`: `Expected: 200, Received: 206`
  for `/media/build-full.av1.mp4`. Fixed: 206 only when the request has a
  `Range` header; `tests/hosting.spec.ts` checks both.

## Open questions

1. Move the two stills into `app/images/` as `<Picture>` imports (AVIF, phone
   widths) instead of R2? Recommendation: no; they're small WebP already, and
   media.md keeps derived media out of git.
2. Adopt the template's icon set (`theme-color`, `apple-touch-icon`, 32 px PNG)
   and canonical link? Recommendation: yes, later, as its own change with
   artwork from the existing favicons.
3. Worker name `hyparhuts` (as the site already had) or `hyparhuts-org` (like
   `empyreangate-org`)? Recommendation: keep `hyparhuts`.

## Things not to do

- Don't touch Cloudflare, the ops repo, ssg-base, or the live site.
- Don't push without asking.
