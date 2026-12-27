import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import { expectAccessible } from './accessibility'

// The owner opens this page from a file on their own computer. It is not part of the app.
test.skip(({ browserName }) => browserName === 'webkit', 'The owner uses this page on a computer')

const file = pathToFileURL('backup/make-key.html').href

test('the owner makes keys that lock and open a backup', async ({ page }) => {
  await page.goto(file)
  await page.getByRole('button', { name: 'Make the keys' }).click()

  await expect(page.getByRole('heading', { name: /Secret key/ })).toBeFocused()
  const secretKey = (await page.locator('#secret').textContent())!
  const publicKey = (await page.locator('#public').textContent())!
  expect(secretKey).toMatch(/^AGE-SECRET-KEY-1[A-Z0-9]{58}$/)
  // The real program finds the public key from the secret one, and checks how both are written.
  expect(execFileSync('age-keygen', ['-y'], { input: secretKey, encoding: 'utf8' }).trim()).toBe(publicKey)
  await expect(page.getByRole('button', { name: 'Make the keys' })).toBeHidden()
  await expectAccessible(page)
})

test('the page that makes the keys can not send anything', async ({ page }) => {
  await page.goto(file)
  const outcome = await page.evaluate(() => fetch('https://example.com').then(() => 'sent', () => 'refused'))
  expect(outcome).toBe('refused')
})
