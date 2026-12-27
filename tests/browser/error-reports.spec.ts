import { expect, test, type Page } from '@playwright/test'
import { postTrips, signInNewMember } from './people'

/** Stands in for Sentry. Returns the problems it is told about, and the texts they arrived in. */
async function sentry(page: Page) {
  const sent: string[] = []
  await page.route('https://reports.example.com/**', async (route) => {
    sent.push(`${route.request().url()} ${JSON.stringify(route.request().headers())} ${route.request().postData()}`)
    await route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } })
  })
  return { sent, problems: () => sent.map((text) => JSON.parse(text.split('\n')[2]!)) }
}

test('a crash is reported once, with where in the code it happened and nothing about anyone', async ({ page, browserName }) => {
  const { sent, problems } = await sentry(page)
  const now = '2026-12-01T06:00:00+01:00'
  await postTrips('Asta Prøvesen', now, [{ day: '2026-12-02', departure: '07:30' }])
  await signInNewMember(page)
  await expect(page.getByRole('heading', { name: 'Find ture' })).toBeVisible()

  // A mistake that the app is not ready for: a trip without a real time.
  await page.route('**/rest/v1/upcoming_trips*', async (route) => {
    // Not setClock, because Safari's engine hides the details of a crash while Playwright's clock is running.
    const answer = await route.fetch({ headers: { ...route.request().headers(), 'x-test-clock': now } })
    const trips = await answer.json()
    await route.fulfill({ json: trips.map((trip: object) => ({ ...trip, departs_at: 'Asta Prøvesen', arrives_at: 'x' })) })
  })
  await page.goto('/find-ture?tur=made-up-trip')

  await expect.poll(problems).toMatchObject([
    {
      environment: 'live',
      tags: { part: 'app', phone: browserName === 'webkit' ? 'iPhone' : 'Android' },
      sdk: { settings: { infer_ip: 'never' } },
      exception: { values: [{ type: 'RangeError' }] },
    },
  ])
  const { frames } = problems()[0].exception.values[0].stacktrace
  expect(frames.at(-1).abs_path).toMatch(/^http:\/\/127\.0\.0\.1:4173\/assets\/.+\.js$/)
  expect(sent.join()).not.toMatch(/Asta|Prøvesen|Møllergade|made-up-trip/)

  // What Sentry needs to show the readable code.
  const map = await page.request.get(`${frames.at(-1).abs_path}.map`)
  expect((await map.json()).sources.join()).toContain('src/App.tsx')
})

test('the owner is warned when codes can not be emailed', async ({ page }) => {
  const { sent, problems } = await sentry(page)
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({ status: 500, json: { code: 500, error_code: 'unexpected_failure', msg: 'Error sending magic link email' } }),
  )
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill('asta@example.com')
  await page.getByRole('button', { name: 'Send kode' }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  await expect.poll(problems).toMatchObject([{ environment: 'live', fingerprint: ['emails_failing', ''] }])
  expect(sent.join()).not.toContain('asta')
})

test('the owner is warned when the program that emails codes does not answer', async ({ page }) => {
  const { problems } = await sentry(page)
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({
      status: 422,
      json: { code: 422, error_code: 'hook_timeout_after_retry', msg: 'Failed to reach hook after maximum retries' },
    }),
  )
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill('asta@example.com')
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('alert')).toHaveText('Noget gik galt. Prøv igen om lidt.')
  await expect.poll(problems).toMatchObject([{ fingerprint: ['emails_failing', ''] }])
})

test('the owner is not warned when someone asks for codes too often', async ({ page }) => {
  const { sent } = await sentry(page)
  await page.route('**/auth/v1/otp*', (route) =>
    route.fulfill({
      status: 429,
      json: {
        code: 429,
        error_code: 'over_email_send_rate_limit',
        msg: 'For security purposes, you can only request this after 42 seconds.',
      },
    }),
  )
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill('asta@example.com')
  await page.getByRole('button', { name: 'Send kode' }).click()

  await expect(page.getByRole('alert')).toContainText('Vent et minut')
  expect(sent).toEqual([])
})
