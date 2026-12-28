import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { madeUpEmail } from '../emails'
import { expectAccessible } from './accessibility'
import { addressSearch, codeFor, leakedPasswords, removedMember, signIn, signInNewMember } from './people'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const press = (page: Page, name: string) => page.getByRole('button', { name }).click()

/** Goes from the front page to the step where a password is chosen. */
async function confirmEmail(page: Page, email = madeUpEmail()) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Opret profil' }).click()
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
  await page.getByLabel('Kode').fill(await codeFor(email))
  await press(page, 'Fortsæt')
  await expect(heading(page, 'Vælg en adgangskode')).toBeVisible()
  return email
}

async function choosePassword(page: Page, password = 'k7-Fjord-sejler') {
  await page.getByLabel('Adgangskode').fill(password)
  await press(page, 'Fortsæt')
}

test('a visitor signs up, stays signed in, signs out and signs in again', async ({ page }) => {
  await leakedPasswords(page)
  const email = madeUpEmail()
  const password = 'k7-Fjord-sejler'

  await page.goto('/')
  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
  const logo = page.locator('.logo img')
  await expect(logo).toBeVisible()
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await expectAccessible(page)
  await page.getByRole('link', { name: 'Opret profil' }).click()

  await expect(heading(page, 'Hvad er din e-mail?')).toBeVisible()
  await expect(page.getByText('Ingen andre medlemmer kan se den.')).toBeVisible()
  await expect(page.getByLabel('E-mail')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Start forfra' })).toHaveCount(0)
  await expectAccessible(page)
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')

  await expect(heading(page, 'Skriv koden')).toBeVisible()
  await expect(page.getByText('tilfældige tal')).toHaveCount(0)
  await expectAccessible(page)
  await page.getByLabel('Kode').fill(await codeFor(email))
  await press(page, 'Fortsæt')

  await expect(heading(page, 'Vælg en adgangskode')).toBeVisible()
  await expectAccessible(page)
  await choosePassword(page, password)

  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()
  await expect(page.getByText('kan dine passagerer se nummeret')).toBeVisible()
  await expectAccessible(page)
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await press(page, 'Opret profil')

  await expect(heading(page, 'Få besked på telefonen')).toBeVisible()
  await expect(page.getByText('Trin 5 af 5')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Besked om nye ture' })).toBeChecked()
  await expect(page.getByRole('heading', { name: 'Læg appen på hjemmeskærmen' })).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('link', { name: 'Ikke nu' }).click()

  await expect(heading(page, 'Find ture')).toBeVisible()
  await page.reload()
  await expect(heading(page, 'Find ture')).toBeVisible()

  await page.getByRole('link', { name: 'Min profil' }).click()
  await press(page, 'Log ud')
  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)

  await page.getByRole('link', { name: 'Log ind' }).click()
  await expect(heading(page, 'Log ind')).toBeVisible()
  await expectAccessible(page)
  await signIn(page, { email, password })
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test('a visitor sees the front page whichever address they open', async ({ page }) => {
  await page.goto('/mine-ture')

  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
  await expect(page.getByText('Du skal have en profil for at se turene')).toBeVisible()
})

test('a wrong email is explained before anything is sent', async ({ page }) => {
  await page.goto('/opret-profil')

  await page.getByLabel('E-mail').fill('asta')
  await press(page, 'Send kode')

  await expect(page.getByRole('alert')).toHaveText('Skriv en rigtig e-mail, for eksempel navn@eksempel.dk.')
  await expect(page.getByLabel('E-mail')).toBeFocused()
  await expect(page.getByLabel('E-mail')).toHaveValue('asta')
  await expectAccessible(page)
})

test('pressing "send a new code" twice does not show an error', async ({ page }) => {
  const email = madeUpEmail()
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
  await codeFor(email)
  await page.waitForTimeout(2100) // Longer than supabase/config.jsonc makes people wait.

  await page.getByRole('button', { name: 'Send en ny kode' }).dblclick()

  await expect(page.getByRole('status')).toHaveText('Vi har sendt en ny kode.')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a wrong code is refused, and a new one can be sent', async ({ page }) => {
  const email = madeUpEmail()
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
  const first = await codeFor(email)

  await page.getByLabel('Kode').fill(first === '123456' ? '654321' : '123456')
  await press(page, 'Fortsæt')
  await expect(page.getByRole('alert')).toHaveText('Koden er forkert eller for gammel. Prøv igen, eller få en ny.')

  await expect(async () => {
    await press(page, 'Send en ny kode')
    await expect(page.getByRole('status')).toHaveText('Vi har sendt en ny kode.', { timeout: 500 })
  }).toPass()
  await page.getByLabel('Kode').fill(await codeFor(email, 2))
  await press(page, 'Fortsæt')

  await expect(heading(page, 'Vælg en adgangskode')).toBeVisible()
})

test('a leaked password is refused, and the password is not sent to the list', async ({ page }) => {
  const leaked = 'sommer2024'
  const sent = await leakedPasswords(page, [leaked])
  await confirmEmail(page)

  await choosePassword(page, 'kort')
  await expect(page.getByRole('alert')).toHaveText('Adgangskoden skal have mindst 8 tegn.')
  expect(sent).toEqual([])

  await choosePassword(page, leaked)
  await expect(page.getByRole('alert')).toHaveText('Denne adgangskode er for almindelig. Vælg en anden.')

  const hash = createHash('sha1').update(leaked).digest('hex').toUpperCase()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain(`/range/${hash.slice(0, 5)}`)
  expect(sent[0]).not.toContain(leaked)
  expect(sent[0]!.toUpperCase()).not.toContain(hash.slice(5))

  await choosePassword(page, 'k7-Fjord-sejler')
  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()
})

test("a password that can't be checked is not accepted", async ({ page }) => {
  await page.route('https://api.pwnedpasswords.com/**', (route) => route.abort())
  await confirmEmail(page)

  await choosePassword(page)

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke tjekke adgangskoden lige nu')
})

test('a password that is too long for the sign-in service is explained', async ({ page }) => {
  await leakedPasswords(page)
  await confirmEmail(page)

  await choosePassword(page, 'æ'.repeat(37))

  await expect(page.getByRole('alert')).toHaveText('Adgangskoden er for lang. Vælg en kortere.')
})

test('losing the connection while giving details is explained', async ({ page }) => {
  await leakedPasswords(page)
  await confirmEmail(page)
  await choosePassword(page)
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await page.route('**/rest/v1/**', (route) => route.abort())

  await press(page, 'Opret profil')

  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
})

test('someone signing up can add their address', async ({ page }) => {
  await leakedPasswords(page)
  await addressSearch(page)
  await confirmEmail(page)
  await choosePassword(page)
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()

  await page.getByLabel('Adresse (valgfri)').fill('Bergmannsvej 4')
  await press(page, 'Opret profil')
  await expect(page.getByRole('alert')).toHaveText('Vælg en adresse på listen, eller lad feltet stå tomt.')
  await page.getByRole('option', { name: 'Bergmannsvej 4B, Thurø, 5700 Svendborg' }).click()
  await press(page, 'Opret profil')
  await page.getByRole('link', { name: 'Ikke nu' }).click()

  await expect(heading(page, 'Find ture')).toBeVisible()
  await page.getByRole('link', { name: 'Min profil' }).click()
  await expect(page.getByText('Bergmannsvej 4B, Thurø, 5700 Svendborg')).toBeVisible()
})

test('all details except the address are required, and what was typed is kept', async ({ page }) => {
  await leakedPasswords(page)
  await confirmEmail(page)
  await choosePassword(page)
  await page.getByLabel('Telefon').fill('1234567')

  await press(page, 'Opret profil')

  await expect(page.getByRole('alert')).toHaveText([
    'Skriv dit navn.',
    'Skriv et dansk telefonnummer med 8 tal.',
    'Du skal være 18 år eller ældre for at være med.',
  ])
  await expect(page.getByLabel('Navn')).toBeFocused()
  await expect(page.getByLabel('Telefon')).toHaveValue('1234567')
  await expectAccessible(page)
})

test('someone who stops halfway continues where they need to', async ({ page }) => {
  await leakedPasswords(page)
  await confirmEmail(page)
  await choosePassword(page)
  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()

  await page.reload()

  await expect(heading(page, 'Vælg en adgangskode')).toBeVisible()
  await choosePassword(page)
  await expect(heading(page, 'Fortæl, hvem du er')).toBeVisible()

  await press(page, 'Brug en anden e-mail')
  await expect(heading(page, 'Hvad er din e-mail?')).toBeVisible()
})

test('a wrong password is refused without saying which part was wrong', async ({ page }) => {
  const { email } = await signInNewMember(page)
  await page.getByRole('link', { name: 'Min profil' }).click()
  await press(page, 'Log ud')
  await page.getByRole('link', { name: 'Log ind' }).click()

  await signIn(page, { email, password: 'ikke-den-rigtige' })

  await expect(page.getByRole('alert')).toHaveText('E-mail eller adgangskode er forkert.')
})

test('a member without a connection is told so and can try again', async ({ page }) => {
  await signInNewMember(page)
  await page.route('**/rest/v1/**', (route) => route.abort())

  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse')
  await expectAccessible(page)

  await page.unroute('**/rest/v1/**')
  await press(page, 'Prøv igen')
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test('a member who returns without a connection after hours away is not shown as signed out', async ({ page }) => {
  await signInNewMember(page)
  await page.route(/\/(rest|auth)\/v1\//, (route) => route.abort())
  await page.clock.setFixedTime(Date.now() + 3 * 60 * 60 * 1000)

  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Vi kan ikke få forbindelse', { timeout: 10_000 })

  await page.unroute(/\/(rest|auth)\/v1\//)
  await page.clock.setFixedTime(Date.now())
  await press(page, 'Prøv igen')
  await expect(heading(page, 'Find ture')).toBeVisible()
})

test('a member whose sign-in is no longer valid comes to the front page', async ({ page }) => {
  await signInNewMember(page)
  await page.route('**/auth/v1/token*', (route) =>
    route.fulfill({
      status: 400,
      headers: { 'access-control-allow-origin': '*' },
      json: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' },
    }),
  )
  await page.clock.setFixedTime(Date.now() + 3 * 60 * 60 * 1000)

  await page.reload()

  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
})

test('someone who was removed is told that the email is refused, and can choose another', async ({ page }) => {
  await leakedPasswords(page)
  const { email } = await removedMember()

  await confirmEmail(page, email)
  await choosePassword(page)
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await press(page, 'Opret profil')

  await expect(page.getByText('E-mailen kan ikke bruges til at oprette en profil.')).toBeVisible()
  await expectAccessible(page)
  await press(page, 'Brug en anden e-mail')
  await expect(heading(page, 'Hvad er din e-mail?')).toBeVisible()
})

test('someone who can not find the code is told to look in their spam folder, also when resetting a password', async ({ page }) => {
  for (const address of ['/opret-profil', '/glemt-adgangskode']) {
    await page.goto(address)
    await page.getByLabel('E-mail').fill(madeUpEmail())
    await page.getByRole('button', { name: 'Send kode' }).click()

    await expect(page.getByLabel('Kode', { exact: true })).toHaveAccessibleDescription(/Kan du ikke finde den, så kig i spam/)
  }
})

test('a new screen never takes the focus from a field that someone has begun to use', async ({ page }) => {
  // Someone who is faster than any person: in the field at the moment it is there.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      const field = document.querySelector<HTMLInputElement>('input[type="email"]')
      if (!field) return
      observer.disconnect()
      field.focus()
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/log-ind')
  await expect(heading(page, 'Log ind')).toBeVisible()
  await page.waitForTimeout(300)

  await expect(page.getByLabel('E-mail')).toBeFocused()
})

test('the last step of signing up is not skipped on a slow phone', async ({ page }) => {
  await leakedPasswords(page)
  // React draws the screen when it gets a message from itself. Here the messages are late once the profile is saved,
  // so the app knows that they are a member before it has drawn the next screen.
  await page.addInitScript(() => {
    const realFetch = window.fetch
    const post = MessagePort.prototype.postMessage as (this: MessagePort, message: unknown) => void
    let isSlow = false
    window.fetch = async (input, init) => {
      const answer = await realFetch(input, init)
      if (String(input instanceof Request ? input.url : input).includes('/rpc/complete_sign_up')) isSlow = true
      return answer
    }
    MessagePort.prototype.postMessage = function (message: unknown) {
      if (isSlow) setTimeout(() => post.call(this, message), 500)
      else post.call(this, message)
    }
  })
  const email = madeUpEmail()
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(email)
  await press(page, 'Send kode')
  await page.getByLabel('Kode').fill(await codeFor(email))
  await press(page, 'Fortsæt')
  await choosePassword(page)
  await page.getByLabel('Navn').fill('Asta Prøvesen')
  await page.getByLabel('Telefon').fill('12 34 56 78')
  await page.getByLabel('Jeg er 18 år eller ældre').check()
  await press(page, 'Opret profil')

  await expect(heading(page, 'Få besked på telefonen')).toBeVisible()
})
