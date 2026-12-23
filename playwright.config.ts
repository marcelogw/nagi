import { defineConfig, devices } from '@playwright/test'

// Chromium only, on purpose. This suite exists to prove the app boots, the
// shell renders and the routes navigate — none of which is a browser-engine
// question. Three engines would triple the runtime of every fork's pull
// request to re-answer the same one.
//
// The dev server is started by Playwright itself rather than by a documented
// "run this in another terminal first": a harness with a manual step is a
// harness that gets skipped, and `npm run test:e2e` has to work from a clean
// clone.

const port = 5173
const baseURL = `http://localhost:${port}`

// The dev server has no service worker, so what only exists in the built app —
// `e2e/offline.spec.ts` — runs against the build.
const builtPort = 4173
const builtURL = `http://localhost:${builtPort}`

export default defineConfig({
  testDir: './e2e',
  // A `.only` left in a spec silently stops running the rest of the file (P-23).
  // `npm run quality` rejects it in the repo; this rejects it in CI as well.
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  // An absolute pixel count, not a ratio: a ratio scales with the target's
  // size, so the same tolerance that absorbs antialiasing noise on a small
  // element also hides a disappeared icon on a large one (2% of the nav
  // rail's ~166k px is over 3k px — several icons' worth). 100px is real
  // slack for font-hinting drift between the Docker image the baselines were
  // shot in and CI's Ubuntu runner, and still fails on anything a person
  // would call a visible change.
  expect: {
    toHaveScreenshot: { maxDiffPixels: 100 },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: 'offline.spec.ts',
      // The desktop breakpoint is the default; the one test that cares about
      // the <960px rail → tab-bar switch resizes itself.
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'built',
      testMatch: 'offline.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        baseURL: builtURL,
      },
    },
  ],
  webServer: [
    {
      command: `npm run dev -- --port ${port} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm run build && npm run preview -- --port ${builtPort} --strictPort`,
      url: builtURL,
      // Never reused: a server left running would serve yesterday's build.
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
