import { expect, test, type Page } from '@playwright/test'
import { expectAccessible } from './accessibility'
import { signInNewMember } from './people'

// The way from the program at Cloudflare to GitHub is tested in tests/members/feedback.test.ts.

/** Stands in for our program, which would pass the words on to GitHub. */
async function answerFeedback(page: Page, answer: { status: number; json?: object }) {
  const received: { kind: string; words: string; isSignedIn: boolean }[] = []
  await page.route('**/api/feedback', async (route) => {
    const { authorization = '' } = await route.request().allHeaders()
    received.push({ ...route.request().postDataJSON(), isSignedIn: /^Bearer .{20}/.test(authorization) })
    await route.fulfill(answer)
  })
  return received
}

async function openFeedback(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await page.getByRole('link', { name: 'Meld en fejl eller del en idé' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Fejl eller idé' })).toBeFocused()
}

const send = (page: Page) => page.getByRole('button', { name: 'Send' }).click()

test('a member reports a bug, and knows first that everyone can read it', async ({ page }) => {
  const received = await answerFeedback(page, { status: 204 })
  await openFeedback(page)
  await expect(page.getByText('Alle kan læse det, du skriver')).toBeVisible()
  await expect(page.getByText('Skriv ikke navne, telefonnumre eller adresser')).toBeVisible()
  await expect(page.getByRole('link', { name: 'hej@svendborgturen.dk' })).toHaveAttribute('href', 'mailto:hej@svendborgturen.dk')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expectAccessible(page)

  await send(page)
  await expect(page.getByRole('alert')).toHaveText('Skriv, hvad du vil fortælle.')
  await expect(page.getByLabel('Hvad skete der?')).toBeFocused()
  expect(received).toEqual([])

  await page.getByLabel('Hvad skete der?').fill('Kalenderen lukker ikke.')
  await send(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Min profil' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Tak! Din besked er sendt.' })).toBeVisible()
  expect(received).toEqual([{ kind: 'bug', words: 'Kalenderen lukker ikke.', isSignedIn: true }])
})

test('a member shares an idea, and what they have written stays when they change the kind', async ({ page }) => {
  const received = await answerFeedback(page, { status: 204 })
  await openFeedback(page)
  await page.getByLabel('Hvad skete der?').fill('Vis togtider')
  await page.getByRole('radio', { name: 'Idé' }).check()
  await expect(page.getByLabel('Hvad kunne være bedre?')).toHaveValue('Vis togtider')
  await send(page)
  await expect(page.getByText('Tak! Din besked er sendt.')).toBeVisible()
  expect(received).toEqual([{ kind: 'idea', words: 'Vis togtider', isSignedIn: true }])
})

test('when it can not be sent, the words stay and the member is told what to do', async ({ page }) => {
  await openFeedback(page)
  const words = page.getByLabel('Hvad skete der?')
  await words.fill('Kalenderen lukker ikke.')
  for (const [answer, problem] of [
    [{ status: 502, json: { message: 'feedback_failed' } }, 'Vi kunne ikke sende din besked. Prøv igen senere, eller skriv til hej@svendborgturen.dk.'],
    [{ status: 400, json: { message: 'too_much_feedback' } }, 'Du kan sende fem beskeder om dagen. Prøv igen i morgen, eller skriv til hej@svendborgturen.dk.'],
    [{ status: 500 }, 'Noget gik galt. Prøv igen om lidt.'],
  ] as const) {
    await page.unroute('**/api/feedback')
    await answerFeedback(page, answer)
    await send(page)
    await expect(page.getByRole('alert')).toHaveText(problem)
    await expect(words).toHaveValue('Kalenderen lukker ikke.')
  }
  await page.unroute('**/api/feedback')
  await page.route('**/api/feedback', (route) => route.abort())
  await send(page)
  await expect(page.getByRole('alert')).toHaveText('Vi kan ikke få forbindelse. Tjek dit internet, og prøv igen.')
})
