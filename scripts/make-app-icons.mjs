#!/usr/bin/env node
/**
 * Draws the installed app's icons from the brand symbol in `public/favicon.svg`.
 *
 * Run by hand, once per change to the symbol or the primary colour, and commit
 * the result: `node scripts/make-app-icons.mjs`. Chromium does the drawing, the
 * one Playwright already installs, so no image library joins the project.
 *
 * The drawing is "Selo · app icon" of the design system's `marca.card.html`:
 * the symbol, in the primary's foreground, on the primary. Its proportions —
 * two thirds of the width, a corner of 26 in 96 — are the card's own. The
 * symbol's path is read, never copied: `NagiMark.tsx` says why.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

/** `--primary` and `--primary-foreground`, light theme. An image cannot read a token. */
const PRIMARY = '#008097'
const ON_PRIMARY = '#fcfcfc'

const SYMBOL_WIDTH = 64 / 96
const CORNER = 26 / 96

// The platform cuts its own shape out of a maskable and an Apple icon, so those
// two fill the square; only the plain ones carry the card's rounded corner.
const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-512.png', size: 512, rounded: true },
  { file: 'icon-maskable-512.png', size: 512, rounded: false },
  { file: 'apple-touch-icon.png', size: 180, rounded: false },
]

const favicon = readFileSync('public/favicon.svg', 'utf8')
const path = /<path d="([^"]+)"/.exec(favicon)?.[1]
const viewBox = /viewBox="([^"]+)"/.exec(favicon)?.[1]
if (!path || !viewBox) throw new Error('make-app-icons: no symbol in public/favicon.svg')

const browser = await chromium.launch()
const page = await browser.newPage()
for (const { file, size, rounded } of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`
    <body style="margin:0">
      <div style="width:${size}px;height:${size}px;display:grid;place-items:center;
                  background:${PRIMARY};border-radius:${rounded ? size * CORNER : 0}px">
        <svg width="${size * SYMBOL_WIDTH}" viewBox="${viewBox}" fill="none">
          <path d="${path}" stroke="${ON_PRIMARY}" stroke-width="4.5"
                stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
    </body>`)
  writeFileSync(`public/icons/${file}`, await page.screenshot({ omitBackground: true }))
}
await browser.close()
