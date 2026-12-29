import { expect, test, type Page } from '@playwright/test'
import { madeUpEmail } from '../emails'
import { createMember } from '../made-up-people'
import { expectAccessible } from './accessibility'
import { database } from './people'

// Cloudflare is made up here, because the real one would see that this is a program. What it answers is decided by
// `behaviour`, which runs in the browser.

async function cloudflare(page: Page, behaviour: (options: any, place: HTMLElement) => void) {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `let count = 0
        window.turnstile = {
          render(place, options) {
            options.answer = () => options.callback('answer-' + ++count)
            ;(${behaviour})(options, place)
            return 'box'
          },
          remove() {},
        }`,
    }),
  )
}

/** How Supabase answers without an answer from Cloudflare, when the check is on there. The local copy never asks for one. */
const refuse = (page: Page) =>
  page.route('**/auth/v1/token*', (route) =>
    route.fulfill({
      status: 400,
      json: { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: request disallowed (no captcha_token found)' },
    }),
  )

/** The answers that Supabase was given. */
function answersSent(page: Page) {
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && /auth\/v1\/(otp|token)/.test(request.url())) {
      sent.push(request.postDataJSON().gotrue_meta_security?.captcha_token)
    }
  })
  return sent
}

async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Adgangskode').fill(password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

const panel = (page: Page) => page.getByRole('dialog', { name: 'Bekræft, at du er et menneske' })

test('most people see nothing, and each try gets an answer of its own', async ({ page }) => {
  await cloudflare(page, (options) => options.answer())
  const sent = answersSent(page)
  const login = await createMember(database())
  await page.goto('/log-ind')

  await signIn(page, { ...login, password: 'not-the-password' })
  await expect(page.getByRole('alert')).toContainText('E-mail eller adgangskode er forkert.')
  await signIn(page, login)

  await expect(page.getByRole('heading', { name: 'Find ture' })).toBeVisible()
  expect(sent).toEqual(['answer-1', 'answer-2'])
  await expect(panel(page)).toHaveCount(0)
})

test('asking for a code is checked too', async ({ page }) => {
  await cloudflare(page, (options) => options.answer())
  const sent = answersSent(page)
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(madeUpEmail())
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('heading', { name: 'Skriv koden' })).toBeVisible()
  expect(sent).toEqual(['answer-1'])
})

test('someone Cloudflare is not sure about gets a box to tick, and can go back', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await cloudflare(page, (options, place) => {
    const box = document.createElement('button')
    box.textContent = 'Jeg er et menneske'
    box.onclick = options.answer
    place.append(box)
    options['before-interactive-callback']()
  })
  const sent = answersSent(page)
  const login = await createMember(database())
  await page.goto('/log-ind')

  await signIn(page, login)
  await expect(panel(page).getByRole('heading')).toBeFocused()
  await expectAccessible(page)
  // Going back still asks Supabase, which says no. Without this, the local copy would sign them in.
  await refuse(page)
  await panel(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(panel(page)).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Vi kunne ikke bekræfte, at du er et menneske.')

  await page.unroute('**/auth/v1/token*')
  await signIn(page, login)
  await panel(page).getByRole('button', { name: 'Jeg er et menneske' }).click()
  await expect(page.getByRole('heading', { name: 'Find ture' })).toBeVisible()
  expect(sent.at(-1)).toBe('answer-1')
})

for (const [what, prepare] of [
  ['Cloudflare can not be reached', (page: Page) => page.route('https://challenges.cloudflare.com/**', (route) => route.abort())],
  ['Cloudflare has an error', (page: Page) => cloudflare(page, (options) => options['error-callback']('300010'))],
] as const) {
  test(`when ${what}, Supabase decides`, async ({ page }) => {
    await prepare(page)
    const sent = answersSent(page)
    const login = await createMember(database())
    await page.goto('/log-ind')

    // When the check is on at Supabase.
    await refuse(page)
    await signIn(page, login)
    await expect(page.getByRole('alert')).toContainText('Vi kunne ikke bekræfte, at du er et menneske.')

    // And when it is off.
    await page.unroute('**/auth/v1/token*')
    await signIn(page, login)
    await expect(page.getByRole('heading', { name: 'Find ture' })).toBeVisible()
    expect(sent).toEqual([undefined, undefined])
  })
}

test('the browser lets in Cloudflare’s box, and nobody else’s', async ({ request }) => {
  const rules = (await request.get('/')).headers()['content-security-policy']
  expect(rules).toContain("script-src 'self' https://challenges.cloudflare.com;")
  expect(rules).toContain('frame-src https://challenges.cloudflare.com;')
})
