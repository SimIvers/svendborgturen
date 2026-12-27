import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { signInNewMember } from './people'

/** Gives the app an answer it is not ready for, so it crashes while it draws the screen that uses the list. */
const breakList = (page: Page, list: string) =>
  page.route(`**/rest/v1/${list}*`, (route) => route.fulfill({ json: [{ id: 'made-up-trip', direction: 'to_nyborg' }] }))

const message = (page: Page) => page.getByRole('heading', { level: 1, name: 'Noget gik galt' })

test('when a tab crashes, the member sees a message and can use the other tabs', async ({ page }) => {
  await signInNewMember(page)
  await breakList(page, 'upcoming_trips')
  await page.goto('/find-ture')

  await expect(message(page)).toBeFocused()
  await expect(page.getByRole('main')).toContainText('tjek under Mine ture')
  await expect(page).toHaveTitle('Noget gik galt · Svendborgturen')
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Mine ture' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Mine ture' })).toBeVisible()
  await expect(message(page)).toBeHidden()
})

test('when a screen without tabs crashes, the member can open the app again', async ({ page }) => {
  await signInNewMember(page)
  await breakList(page, 'trips_i_drive')
  await page.goto('/mine-ture/made-up-trip/aendr')

  await expect(message(page)).toBeFocused()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Åbn appen igen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Find ture' })).toBeVisible()
})
