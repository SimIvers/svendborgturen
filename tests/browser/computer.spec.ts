import { devices, expect, test, type Page } from '@playwright/test'
import { danish } from '../phones'
import { expectAccessible } from './accessibility'
import { signInNewMember } from './people'

const message = (page: Page) => page.getByRole('complementary', { name: 'Svendborgturen er optimeret til telefon' })

test.describe('on a computer', () => {
  test.use({
    // Lets each engine pretend to be a computer: Chrome's on Windows and Safari's on a Mac.
    page: async ({ browser, browserName, baseURL }, use) => {
      const computer = devices[browserName === 'webkit' ? 'Desktop Safari' : 'Desktop Chrome']
      const context = await browser.newContext({ ...computer, ...danish, baseURL, serviceWorkers: 'block' })
      await use(await context.newPage())
      await context.close()
    },
  })

  test('a visitor is told that the app is made for phones, and can still sign up', async ({ page }) => {
    await page.goto('/')

    await expect(message(page)).toBeVisible()
    await expect(message(page)).toContainText(`Åbn ${new URL(page.url()).host} på din telefon`)
    await expect(message(page)).toContainText('gemme den som app på hjemmeskærmen')
    await expectAccessible(page)

    await page.getByRole('link', { name: 'Opret profil' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hvad er din e-mail?' })).toBeVisible()
  })

  test('a member sees it too, and the tabs stay at the bottom of the window', async ({ page }) => {
    // Without the trips of other tests, which can fill more than the window.
    await page.route('**/rest/v1/upcoming_trips*', (route) => route.fulfill({ json: [] }))
    await signInNewMember(page)
    await page.goto('/')

    await expect(message(page)).toBeVisible()
    await expect(page.getByRole('navigation')).toBeInViewport({ ratio: 1 })
    // While the trips are on their way, something as tall as two of them stands there.
    await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
    // Nothing to scroll for: the message takes its space from the empty part of the screen.
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
    await expectAccessible(page)
  })

  test('it fits in a narrow window', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')

    await expect(message(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})

test('a phone does not get the message for computers', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(message(page)).toHaveCount(0)
})
