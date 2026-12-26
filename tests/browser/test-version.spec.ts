import { expect, test } from '@playwright/test'
import { expectAccessible } from './accessibility'

test('every tab is clearly marked as a test', async ({ page }) => {
  for (const address of ['/find-ture', '/mine-ture', '/min-profil']) {
    await page.goto(address)

    await expect(page.getByRole('banner')).toContainText('Testversion')
    await expect(page.getByRole('banner')).toBeInViewport()
    await expectAccessible(page)
  }
})

test('search engines are asked to leave the test version out', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})
