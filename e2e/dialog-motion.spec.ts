/// <reference lib="dom" />
import { expect, test } from '@playwright/test'

/**
 * Modal motion (design skill §8) is real CSS on real elements, so it is
 * checked in a browser: jsdom applies no stylesheet and would pass with the
 * keyframes missing. Checks the animation each layer runs, not pixels mid-
 * flight — a frame-exact screenshot of an animation is a flaky test.
 */

test('the dialog rises in over a fading scrim, and plays its exit before it unmounts', async ({
  page,
}) => {
  await page.goto('/categories')
  await page.getByTestId('category-new').click()

  const dialog = page.getByRole('dialog')
  const overlay = page.locator('[data-slot="dialog-overlay"]')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveCSS('animation-name', 'modal-in')
  await expect(overlay).toHaveCSS('animation-name', 'fade-in')

  await page.keyboard.press('Escape')
  // Still mounted, now running its exit — Radix waits for animationend.
  await expect(dialog).toHaveCSS('animation-name', 'modal-out')
  await expect(dialog).toHaveCount(0)
})

test('under reduced motion the panel only fades, near-instantly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/categories')
  await page.getByTestId('category-delete-groceries').click()

  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveCSS('animation-name', 'fade-in')
  await expect(dialog).toHaveCSS('animation-duration', '0.124s')

  await page.getByTestId('delete-category-cancel').click()
  await expect(dialog).toHaveCount(0)
})

test('an edit form keeps its own title while it fades out', async ({ page }) => {
  await page.goto('/categories')
  await page.getByTestId('category-edit-groceries').click()

  const dialog = page.getByRole('dialog')
  const title = dialog.getByRole('heading')
  await expect(dialog).toBeVisible()
  const editTitle = await title.textContent()

  await page.keyboard.press('Escape')
  // Mid-exit the closing panel must not flip to the create form's title.
  await expect(dialog).toHaveCSS('animation-name', 'modal-out')
  await expect(title).toHaveText(editTitle ?? '')
  await expect(dialog).toHaveCount(0)
})
