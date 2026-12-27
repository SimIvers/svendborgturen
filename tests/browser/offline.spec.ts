import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { signInNewMember } from './people'

// The browser that Playwright normally uses leaves out some of what the phone does in the background.
test.use({ channel: 'chromium' })

const message = (page: Page) => page.getByRole('main').getByText('Vi kan ikke få forbindelse. Tjek dit internet, og prøv igen.')

/** The page is saved in the background, once the app has been opened. */
const isSaved = (page: Page) =>
  expect.poll(() => page.evaluate(async () => !!(await caches.match('/offline')))).toBe(true)

test('someone who opens the app without internet is told so in Danish, and can try again', async ({ page, context }) => {
  await page.goto('/')
  await isSaved(page)

  await context.setOffline(true)
  await page.goto('/mine-ture')
  await expect(message(page)).toBeVisible()
  await expect(page).toHaveTitle('Svendborgturen')
  // The browser refuses styles that the security rules don't mention.
  await expect(page.getByRole('link', { name: 'Prøv igen' })).toHaveCSS('background-color', 'rgb(23, 73, 77)')
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Prøv igen' }).click()
  await expect(message(page)).toBeVisible()

  await context.setOffline(false)
  await page.getByRole('link', { name: 'Prøv igen' }).click()
  await expect(page.getByRole('link', { name: 'Opret profil' })).toBeVisible()
})

test('a member comes back to the screen they wanted, still signed in', async ({ page, context }) => {
  await signInNewMember(page)
  await isSaved(page)
  await context.setOffline(true)
  await page.goto('/mine-ture')
  await expect(message(page)).toBeVisible()

  await context.setOffline(false)
  await page.getByRole('link', { name: 'Prøv igen' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Mine ture' })).toBeVisible()
})

test('with internet, the app always comes from the server, so that a release is seen at once', async ({ page }) => {
  await page.goto('/')
  await isSaved(page)

  expect(await page.evaluate(async () => (await (await caches.open('offline')).keys()).map(({ url }) => new URL(url).pathname))).toEqual([
    '/offline',
  ])
  await page.reload()
  await expect(page.getByRole('link', { name: 'Opret profil' })).toBeVisible()
})

test('the message fits on a very small phone', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await isSaved(page)
  await context.setOffline(true)
  await page.goto('/')
  await expect(message(page)).toBeVisible()

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0)
})
