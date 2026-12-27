import { expect, test } from '@playwright/test'

for (const address of ['/', '/mine-ture', '/service-worker.js']) {
  test(`the browser is told to protect ${address}`, async ({ request }) => {
    const headers = (await request.get(address)).headers()

    const rules = headers['content-security-policy']
    expect(rules).toContain("default-src 'none'")
    expect(rules).toContain("script-src 'self';")
    expect(rules).toContain("frame-ancestors 'none'")
    expect(rules).not.toContain('unsafe')
    expect(headers).toMatchObject({
      'strict-transport-security': 'max-age=31536000',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    })
  })
}

test('the browser refuses to contact anyone that the app has no business with', async ({ page }) => {
  await page.route('https://example.com/**', (route) => route.fulfill({ body: 'reached' }))
  await page.goto('/')

  const answer = await page.evaluate(() => fetch('https://example.com/').then((it) => it.text(), () => 'refused'))

  expect(answer).toBe('refused')
})
