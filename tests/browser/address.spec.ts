import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { addressSearch, signInNewMember } from './people'

const field = (page: Page) => page.getByLabel('Adresse (valgfri)')
const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Forslag' }).getByRole('option')
const save = (page: Page) => page.getByRole('button', { name: 'Gem' }).click()

async function editProfile(page: Page) {
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(page.getByText('Ikke udfyldt')).toBeVisible()
  await page.getByRole('link', { name: 'Redigér' }).click()
}

test('a member goes from a street to a house number, saves the address and removes it again', async ({ page }) => {
  const searches = await addressSearch(page)
  await editProfile(page)

  await field(page).fill('Møllergade')
  await expect(suggestions(page)).toHaveText(['Møllergade, 5700 Svendborg', 'Møllergade, 5960 Marstal'])
  await expectAccessible(page)
  await suggestions(page).first().click()
  // The cursor is where the house number goes.
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('12')
  await expect(field(page)).toHaveValue('Møllergade 12, 5700 Svendborg')
  await suggestions(page).filter({ hasText: 'Møllergade 12, 5700 Svendborg' }).click()
  await expect(suggestions(page)).toHaveCount(0)
  await save(page)

  await expect(page.getByRole('status')).toHaveText('Din profil er gemt.')
  await expect(page.getByText('Møllergade 12, 5700 Svendborg')).toBeVisible()
  expect(new Set(searches.map((search) => search.get('token')))).toEqual(new Set(['made-up-code']))

  await page.getByRole('link', { name: 'Redigér' }).click()
  await expect(field(page)).toHaveValue('Møllergade 12, 5700 Svendborg')
  await page.getByRole('button', { name: 'Ryd adresse' }).click()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
  await save(page)
  await expect(page.getByText('Ikke udfyldt')).toBeVisible()
})

test('changing only the name keeps the address', async ({ page }) => {
  await addressSearch(page)
  await editProfile(page)
  await field(page).fill('Bergmannsvej 4')
  await suggestions(page).first().click()
  await save(page)

  await page.getByRole('link', { name: 'Redigér' }).click()
  await page.getByLabel('Navn').fill('Bo Opdigtet')
  await save(page)

  await expect(page.getByText('Bo Opdigtet')).toBeVisible()
  await expect(page.getByText('Bergmannsvej 4A, Thurø, 5700 Svendborg')).toBeVisible()
})

test('a picked address that is changed by hand must be picked again', async ({ page }) => {
  await addressSearch(page)
  await editProfile(page)
  await field(page).fill('Bergmannsvej 4')
  await suggestions(page).first().click()

  await field(page).press('End')
  await page.keyboard.type('x')
  await save(page)

  await expect(page.getByRole('alert')).toHaveText('Vælg en adresse på listen, eller lad feltet stå tomt.')
  await expect(field(page)).toBeFocused()
  await expectAccessible(page)
})

test('an address can be picked with the keyboard alone', async ({ page }) => {
  await addressSearch(page)
  await editProfile(page)

  await field(page).fill('Bergmannsvej 4')
  await expect(suggestions(page)).toHaveCount(2)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(suggestions(page).last()).toHaveAttribute('aria-selected', 'true')
  await expectAccessible(page)
  await page.keyboard.press('Enter')

  await expect(field(page)).toHaveValue('Bergmannsvej 4B, Thurø, 5700 Svendborg')
  await expect(suggestions(page)).toHaveCount(0)
})

test('a street without a town leads on to its towns', async ({ page }) => {
  await addressSearch(page)
  await editProfile(page)

  await field(page).fill('Mølle')
  await suggestions(page).filter({ hasText: 'Møllergade' }).click()

  await expect(suggestions(page)).toHaveText(['Møllergade, 5700 Svendborg', 'Møllergade, 5960 Marstal'])
})

test('it is explained when nothing is found', async ({ page }) => {
  await addressSearch(page)
  await editProfile(page)

  await field(page).fill('Findes Ikke Vej 1')

  await expect(page.getByText('Vi fandt ingen adresser')).toBeVisible()
  await expectAccessible(page)
})

test.describe('when the search is unavailable', () => {
  for (const [what, answer] of [
    ['cannot be reached', undefined],
    ['refuses the access code', { status: 400, body: 'Ugyldigt token' }],
    ['answers with an error', { json: { status: 'fejl', beskrivelse: 'Fejl' } }],
  ] as const) {
    test(`because it ${what}, that is explained, and the profile can still be saved`, async ({ page }) => {
      await page.route('https://adressevaelger.dk/**', (route) =>
        answer ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...answer }) : route.abort(),
      )
      await editProfile(page)

      await field(page).fill('Møllergade')
      await expect(page.getByText('Vi kan ikke søge efter adresser lige nu')).toBeVisible()
      await expectAccessible(page)
      await page.getByRole('button', { name: 'Ryd adresse' }).click()
      await save(page)

      await expect(page.getByRole('status')).toHaveText('Din profil er gemt.')
    })
  }
})

test('a slow answer to an earlier search does not replace the newest suggestions', async ({ page }) => {
  await addressSearch(page)
  let answerFirst = () => {}
  await page.route(/adressevaelger\.dk.*tekst=M%C3%B8llergade&/, async (route) => {
    await new Promise<void>((resolve) => (answerFirst = resolve))
    await route.fallback()
  })
  await editProfile(page)
  const first = page.waitForRequest(/tekst=M%C3%B8llergade&/)
  await field(page).fill('Møllergade')
  await first
  await field(page).fill('Bergmannsvej 4')
  await expect(suggestions(page)).toHaveCount(2)

  const late = page.waitForResponse(/tekst=M%C3%B8llergade&/)
  answerFirst()
  await late

  await expect(suggestions(page).first()).toHaveText('Bergmannsvej 4A, Thurø, 5700 Svendborg')
})
