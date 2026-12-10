import { defineConfig, devices } from "@playwright/test";

/**
 * Tests run against the built static site as Cloudflare serves it
 * (`bun run preview`, which is `wrangler dev` with wrangler.jsonc, the Worker,
 * and public/_headers), not the dev server.
 *
 * The build is the artifact that gets deployed, and it is the only place where
 * assertions like "the dev feedback overlay is not shipped" mean anything. It
 * also keeps the suite off port 5173 so a dev server can stay running.
 */

const hosting = /hosting\.spec\.ts$/;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: "html",
  use: {
    baseURL: "http://localhost:4173",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: hosting,
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      testIgnore: hosting,
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      testIgnore: hosting,
    },
    // Status codes, headers, and redirects, with plain HTTP requests.
    { name: "hosting", testMatch: hosting },
  ],
  webServer: {
    // The port is set in wrangler.jsonc.
    command: "bun run build && bun run preview",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
