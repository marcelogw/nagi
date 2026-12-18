/// <reference lib="dom" />
import { expect, test, type Locator } from '@playwright/test'

/**
 * Modal motion (design skill §8) is real CSS on real elements, so it is
 * checked in a browser: jsdom applies no stylesheet and would pass with the
 * keyframes missing. Checks the animation each layer runs, not pixels mid-
 * flight — a frame-exact screenshot of an animation is a flaky test.
 */

const animationOf = (locator: Locator) =>
  locator.evaluate((element) => getComputedStyle(element).animationName)

test('the dialog rises in over a fading scrim, and plays its exit before it unmounts', async ({
  page,
}) => {
  await page.goto('/categories')
  await page.getByTestId('category-new').click()

  const dialog = page.getByRole('dialog')
  const overlay = page.locator('[data-slot="dialog-overlay"]')
  await expect(dialog).toBeVisible()
  expect(await animationOf(dialog)).toBe('modal-in')
  expect(await animationOf(overlay)).toBe('fade-in')

  await page.keyboard.press('Escape')
  // Still mounted, now running its exit — Radix waits for animationend.
  expect(await animationOf(dialog)).toBe('modal-out')
  await expect(dialog).toHaveCount(0)
})

test('under reduced motion the panel only fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/categories')
  await page.getByTestId('category-delete-groceries').click()

  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  expect(await animationOf(dialog)).toBe('fade-in')

  await page.getByTestId('delete-category-cancel').click()
  await expect(dialog).toHaveCount(0)
})
