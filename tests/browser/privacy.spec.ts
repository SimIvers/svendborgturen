import { expect, test, type Page } from '@playwright/test'
import { madeUpEmail } from '../emails'
import { expectAccessible } from './accessibility'
import { codeFor, signInNewMember } from './people'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const follow = (page: Page, name: string) => page.getByRole('link', { name }).click()
const back = (page: Page) => page.getByRole('button', { name: 'Tilbage' }).click()

const notice = 'Sådan bruger vi dine oplysninger'
const community =
  'Svendborgturen er et fællesskab for nemmere og grønnere pendling. Det koster ikke noget at være med eller at køre med, men tag gerne snacks og dårlige jokes med som passager.'

test('a visitor reads what the app is and how their details are used, before signing up', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText(community)).toBeVisible()

  await follow(page, notice)

  await expect(heading(page, notice)).toBeFocused()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Hvem er ansvarlig?',
    'Hvad gemmer vi, og hvorfor?',
    'Hvem kan se dine oplysninger?',
    'Hvor længe gemmer vi dem?',
    'Hvilke firmaer hjælper os?',
    'Sådan får du dem slettet',
    'Dine andre rettigheder',
  ])
  await expect(page.getByText('Simon Iversen står bag Svendborgturen')).toBeVisible()
  await expect(page.getByText('Vi tæller, hvor mange der opretter sig')).toBeVisible()
  await expect(page.getByRole('link', { name: 'hej@svendborgturen.dk' }).first()).toHaveAttribute(
    'href',
    'mailto:hej@svendborgturen.dk',
  )
  await expectAccessible(page)
  await back(page)
  await expect(heading(page, 'Kør sammen til toget')).toBeVisible()
})

test('someone signing up can read it before giving their email, and goes back to signing up', async ({ page }) => {
  await page.goto('/opret-profil')

  await follow(page, notice)
  await expect(heading(page, notice)).toBeVisible()
  await back(page)

  await expect(heading(page, 'Hvad er din e-mail?')).toBeVisible()
})

test('a member finds it and the contact email in My profile', async ({ page }) => {
  await signInNewMember(page)
  await follow(page, 'Min profil')

  await expect(page.getByText(community)).toBeVisible()
  await expect(page.getByRole('link', { name: 'hej@svendborgturen.dk' })).toHaveAttribute(
    'href',
    'mailto:hej@svendborgturen.dk',
  )
  await follow(page, notice)
  await expect(heading(page, notice)).toBeVisible()
  await back(page)

  await expect(heading(page, 'Min profil')).toBeVisible()
})

test('it opens from its own address, also halfway through signing up and without a connection', async ({ page }) => {
  const email = madeUpEmail()
  await page.goto('/opret-profil')
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Send kode' }).click()
  await page.getByLabel('Kode').fill(await codeFor(email))
  await page.getByRole('button', { name: 'Fortsæt' }).click()
  await expect(heading(page, 'Vælg en adgangskode')).toBeVisible()

  await page.goto('/privatliv')
  await expect(heading(page, notice)).toBeVisible()

  await page.route(/\/(rest|auth)\/v1\//, (route) => route.abort())
  await page.reload()
  await expect(heading(page, notice)).toBeVisible()
})
