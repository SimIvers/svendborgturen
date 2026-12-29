import { expect, test } from '@playwright/test'

// Runs against the real versions, so it must never change anything there or use a member's account. It doesn't look
// at the Danish text either, because the live version can be older than this file.

// Cloudflare's check would see that this is a program, and ask it to prove that it is a person.
test.beforeEach(({ page }) => page.route('https://challenges.cloudflare.com/**', (route) => route.abort()))

test('the app opens, and its database answers someone who signs in', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', ({ message }) => crashes.push(message))

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.goto('/log-ind')
  await page.locator('input[type="email"]').fill('nobody@example.com')
  await page.locator('input[type="password"]').fill('not-a-real-password')
  const answer = page.waitForResponse((response) => response.url().includes('/auth/v1/token') && response.request().method() === 'POST')
  await page.locator('button[type="submit"]').click()

  // Both answers can only come from a sign-in service that works: "wrong email or password", and "not a person".
  expect(await (await answer).text()).toMatch(/invalid_credentials|captcha_failed/)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(crashes).toEqual([])
})

test('a stranger can not read anything about members', async ({ page, request }) => {
  // Anyone can find the database's address and public key in the app. This finds them in the same way.
  await page.goto('/log-ind')
  await page.locator('input[type="email"]').fill('nobody@example.com')
  await page.locator('input[type="password"]').fill('not-a-real-password')
  const asked = page.waitForRequest((request) => request.url().includes('/auth/v1/token') && request.method() === 'POST')
  await page.locator('button[type="submit"]').click()
  const signIn = await asked
  const apikey = (await signIn.headerValue('apikey'))!
  const ask = (path: string) => request.get(`${new URL(signIn.url()).origin}${path}`, { headers: { apikey } })

  // A sign that the key works, so that the refusals below are not about the key.
  expect((await ask('/auth/v1/settings')).status()).toBe(200)
  for (const list of ['members', 'trips', 'bookings', 'phones', 'my_profile', 'upcoming_trips', 'trips_i_drive', 'trips_i_joined']) {
    const answer = await ask(`/rest/v1/${list}?limit=1`)
    // Refused, or not there yet: live can be older than this file.
    expect([401, 404], `${list} answered ${answer.status()}`).toContain(answer.status())
  }
})

test('the program that sends emails and notifications is there', { tag: '@after-release' }, async ({ request }) => {
  const answer = await request.post('/api/send-email', { data: {} })

  // It refuses, because this doesn't come from Supabase. Before the keys for emails are added, it can't tell: 500.
  expect([401, 500]).toContain(answer.status())
})

test('the app says which release it is', { tag: '@after-release' }, async ({ request }) => {
  // Open apps ask for this to find out that they are old, and the check of the previous app to find what is live.
  expect(await (await request.get('/release.txt')).text()).toMatch(/^[0-9a-f]{40}$/)
})
