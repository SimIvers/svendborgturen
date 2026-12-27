import { expect, test } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { signInNewMember } from './people'

test.beforeEach(async ({ page }) => {
  await signInNewMember(page)
})

test('the app opens on Find trips', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Find ture' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Find ture' })).toHaveAttribute('aria-current', 'page')
})

for (const label of ['Find ture', 'Mine ture', 'Min profil']) {
  test(`the tab "${label}" opens, is the only one marked as active, and is accessible`, async ({ page }) => {
    await page.goto('/')
    const tabs = page.getByRole('navigation')

    await tabs.getByRole('link', { name: label }).click()

    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible()
    await expect(tabs.getByRole('link')).toHaveCount(3)
    await expect(tabs.locator('[aria-current="page"]')).toHaveText([label])
    await expect(page.getByRole('main').getByText('Svendborgturen', { exact: true })).toBeVisible()
    await expectAccessible(page)
  })
}

test('the logo shows while the app is opening on a slow connection', async ({ page }) => {
  let answer = () => {}
  await page.route('**/rest/v1/my_profile*', async (route) => {
    await new Promise<void>((resolve) => (answer = resolve))
    await route.continue()
  })
  await page.goto('/')

  await expect(page.getByText('Svendborgturen', { exact: true })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expectAccessible(page)

  answer()
  await expect(page.getByRole('heading', { level: 1, name: 'Find ture' })).toBeVisible()
})

test("the phone's back button returns to the previous tab", async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Min profil' })).toBeVisible()

  await page.goBack()

  await expect(page.getByRole('heading', { level: 1, name: 'Find ture' })).toBeVisible()
})

test("a tab's own address can be opened directly", async ({ page }) => {
  await page.goto('/mine-ture')

  await expect(page.getByRole('heading', { level: 1, name: 'Mine ture' })).toBeVisible()
})

test('the live version is not marked as a test', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Testversion')).toHaveCount(0)
})
