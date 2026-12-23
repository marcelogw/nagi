import { fileURLToPath } from 'node:url'
import { configDefaults, coverageConfigDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Tests run under a non-UTC timezone on purpose. Parsing a date-only string with
// `new Date('2026-07-01')` yields UTC midnight, which is the previous day here —
// the single defect family that did the most damage in the predecessor app. Under
// UTC that bug is invisible, so the suite has to run somewhere else. São Paulo is
// also the app's primary market. CI sets the same value on the test job.
//
// Set on the parent process so forked test workers inherit it at startup.
process.env.TZ = 'America/Sao_Paulo'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable, and offline after the first load. `docs/decisions.md` has the
    // why; `src/stores/app-update-store.ts` watches for a new version.
    VitePWA({
      // The new version waits for the reader to say so: reloading on its own
      // would throw away whatever they were typing.
      registerType: 'prompt',
      // `watchForAppUpdate` registers it. A second, injected registration would not
      // know about the toast.
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Nagi',
        short_name: 'Nagi',
        start_url: '/',
        display: 'standalone',
        // `--surface` and `--background`, light theme: a manifest cannot read a
        // token, nor hold a second theme. Once the app runs, the bar's colour
        // follows the theme (`applyResolvedTheme`).
        theme_color: '#fbfeff',
        background_color: '#f0fbfe',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Every chunk, not only the first download: a screen nobody has opened
        // yet, and the other language, have to open offline too.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // The page that installs the worker is served by it from then on, so
        // the first visit is already enough to go offline.
        clientsClaim: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // `scripts/check-bundle.mjs` reads it to tell the first download from the
  // chunks a route loads on the way to its screen.
  build: { manifest: true },
  // Vitest config lives here rather than in its own file: a separate
  // vitest.config.ts *replaces* this one instead of merging with it, so the
  // `@` alias above had to be repeated and immediately drifted.
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'domain',
          include: ['src/domain/**/*.test.ts'],
          // Node, not jsdom, and deliberately so: `domain/` is pure functions.
          // Without a DOM in scope, a module that reaches for `window` or
          // `document` fails here instead of passing and drifting.
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'scripts',
          include: ['scripts/**/*.test.ts'],
          // Repo tooling: shells out to oxlint and touches the filesystem, so
          // it wants node and the longer timeout a real process needs.
          environment: 'node',
          testTimeout: 20_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'app',
          include: ['src/**/*.test.{ts,tsx}'],
          // Spread, never replace: a bare array drops Vitest's own defaults
          // (node_modules, dist, build caches) and the scanner starts walking
          // directories it has no business in.
          exclude: [...configDefaults.exclude, 'src/domain/**'],
          environment: 'jsdom',
          setupFiles: ['./vitest.setup.ts'],
          // Node 25+ ships its own Web Storage global, and without
          // `--localstorage-file` that `localStorage` is undefined — and it
          // shadows jsdom's, so zustand `persist` throws. Turning Node's off
          // lets jsdom's through. Node 22.4+ accepts the flag,
          // below the floor `engines` in package.json sets.
          execArgv: ['--no-experimental-webstorage'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**'],
      // Two project exclusions on top of the defaults. Spreading matters here
      // too: replacing the defaults outright would count the test files
      // themselves as covered source and quietly inflate the number.
      //
      // The list does not grow. A module that is hard to test is a design
      // problem to fix, not a line to add here — in the predecessor the
      // riskiest code (the migrations) was excluded and shipped unmeasured.
      exclude: [...coverageConfigDefaults.exclude, 'src/components/ui/**', 'src/test/**'],
    },
  },
})
