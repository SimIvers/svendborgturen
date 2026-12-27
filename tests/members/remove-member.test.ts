import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, inject, test } from 'vitest'
import { details } from '../made-up-people'
import { makePhone } from '../push'
import { codeFor, setClock, signedInMember, visitor } from './people'
import { book, bookedTrip, cancel, cancelled, drives, find, joined, memberWithContactDetails, post, type Person } from './trips'

const database = inject('database')

beforeEach(() => setClock('2027-01-04T06:00:00+01:00'))

/** The person running the service, at the same time as everyone else in the test. */
const owner = () => visitor(database.secretKey)

const preview = (search: string) => owner().rpc('preview_removal', { search })

const remove = (member_id: string, name: string) => owner().rpc('remove_member', { member_id, name })

async function removeAccount(person: Person) {
  const { id } = (await person.auth.getUser()).data.user!
  const { name } = (await person.from('my_profile').select().single()).data!
  const { error } = await remove(id, name)
  if (error) throw error
}

async function news(person: Person) {
  const { data, error } = await person.from('my_trip_news').select().order('id')
  if (error) throw error
  return data
}

/** Confirms an email with a code, as in the app, and tries to finish signing up. */
async function signUp(email: string) {
  const person = visitor()
  await person.auth.signInWithOtp({ email })
  const { error } = await person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })
  if (error) throw error
  const { error: refused } = await person.rpc('complete_sign_up', { ...details, street: null, house_number: null, town: null })
  return { person, refused }
}

describe('the preview', () => {
  test('shows who it is, and the upcoming trips and bookings that would end', async () => {
    const [{ person, name, phone }, other] = await Promise.all([memberWithContactDetails('11 22 33 44'), bookedTrip()])
    await post(person, { day: '2027-01-05' })
    const [{ id }] = (await drives(person)).data!
    await book(other.passenger, id)
    await book(person, other.id)
    const { id: member_id } = (await person.auth.getUser()).data.user!

    const { data, error } = await preview(name)

    expect(error).toBeNull()
    const who = { member_id, name, phone }
    expect(data).toMatchObject([
      { ...who, role: 'passenger', direction: 'to_nyborg', departs_danish_time: '2027-01-04T07:30:00', street: 'Møllergade', passengers: 2 },
      { ...who, role: 'driver', direction: 'to_nyborg', departs_danish_time: '2027-01-05T07:30:00', street: 'Møllergade', passengers: 1 },
    ])
  })

  test('leaves out trips that would not change, because they have departed or are cancelled', async () => {
    const { id, name, driver } = await bookedTrip()
    await post(driver, { day: '2027-01-05' })
    await cancel(driver, id)
    setClock('2027-01-05T07:45:00+01:00')

    expect((await preview(name)).data).toMatchObject([{ name, role: null, street: null, passengers: null }])
  })

  test('says who to call, because they have no notifications or the trip leaves soon', async () => {
    const [driver, passenger, withPhone] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
      memberWithContactDetails('33 33 33 33'),
    ])
    await post(driver.person)
    const [{ id }] = (await drives(driver.person)).data!
    await book(passenger.person, id)
    await book(withPhone.person, id)
    await withPhone.person.rpc('connect_phone', makePhone().connection)
    const toCall = async (name: string) => (await preview(name)).data![0].to_call as string | null

    expect(await toCall(driver.name)).toBe(`${passenger.name} 22 22 22 22`)
    // The driver only. The other passengers keep their seats.
    expect(await toCall(passenger.name)).toBe(`${driver.name} 11 11 11 11`)
    await driver.person.rpc('connect_phone', makePhone().connection)
    expect(await toCall(passenger.name)).toBeNull()

    setClock('2027-01-04T07:00:00+01:00')
    expect(await toCall(passenger.name)).toBe(`${driver.name} 11 11 11 11`)
    expect((await toCall(driver.name))!.split(', ').sort()).toEqual(
      [`${passenger.name} 22 22 22 22`, `${withPhone.name} 33 33 33 33`].sort(),
    )
  })

  test('changes nothing', async () => {
    const { id, name, driver, passenger } = await bookedTrip()

    expect((await preview(name)).data).toHaveLength(1)

    expect((await driver.from('my_profile').select()).data).toMatchObject([{ name }])
    expect((await joined(passenger)).data).toMatchObject([{ id }])
    expect(await news(passenger)).toEqual([])
  })

  test('finds a member by the whole email, the phone number or part of the name, and shows no email', async () => {
    const { name, email } = await memberWithContactDetails('87 65 43 21')

    for (const search of [email, ` ${email.toUpperCase()} `, name.slice(3).toUpperCase()]) {
      const { data } = await preview(search)
      expect(data).toMatchObject([{ name }])
      expect(JSON.stringify(data)).not.toContain(email)
    }
    for (const search of ['87654321', '+45 87 65 43 21']) {
      expect((await preview(search)).data!.map((row: { name: string }) => row.name)).toContain(name)
    }
    expect((await preview(email.slice(1))).data).toEqual([])
  })

  test('refuses to list everyone', async () => {
    for (const search of ['', '  ', 'a']) expect((await preview(search)).error?.message).toBe('search_too_short')
  })
})

describe('removing a member', () => {
  test('cancels their upcoming trips, and the passengers are told, but not why', async () => {
    const { id, name, driver, passenger } = await bookedTrip()

    await removeAccount(driver)

    expect((await joined(passenger)).data).toEqual([])
    expect((await cancelled(passenger)).data).toMatchObject([{ id, message: null, contacts: [] }])
    expect(await news(passenger)).toMatchObject([{ kind: 'cancelled', trip_id: id, driver_name: '', message: null }])
    expect((await find(passenger, name)).data).toEqual([])
  })

  test('frees their seats, and the drivers are told, but not why', async () => {
    const { id, driver, passenger } = await bookedTrip()

    await removeAccount(passenger)

    expect((await drives(driver)).data).toMatchObject([{ id, passengers: [] }])
    expect(await news(driver)).toMatchObject([
      { kind: 'left', trip_id: id, passenger_name: '', message: null },
    ])
  })

  test('removes their account and signs them out', async () => {
    const { person, name } = await memberWithContactDetails('11 11 11 11')

    await removeAccount(person)

    expect((await preview(name)).data).toEqual([])
    expect((await person.from('my_profile').select()).data).toEqual([])
    expect((await person.auth.refreshSession()).data.session).toBeNull()
  })

  test('refuses the same email at sign-up, however it is written', async () => {
    const { person, email } = await memberWithContactDetails('11 11 11 11')
    await removeAccount(person)

    const again = await signUp(email.toUpperCase())

    expect(again.refused?.message).toBe('email_refused')
    expect((await again.person.from('my_profile').select()).data).toEqual([])
    // The previous version of the app may still use the operation without an address.
    expect((await again.person.rpc('complete_sign_up', details)).error?.message).toBe('email_refused')
  })

  test('keeps only a scrambled form of the email', async () => {
    const { person, email } = await memberWithContactDetails('11 11 11 11')
    const before = await owner().from('removed_emails').select()

    await removeAccount(person)

    const { data } = await owner().from('removed_emails').select()
    const known = new Set(before.data!.map((row) => row.scrambled_email))
    const added = data!.filter((row) => !known.has(row.scrambled_email))
    expect(added.length).toBeGreaterThan(0)
    for (const row of added) {
      expect(Object.keys(row)).toEqual(['scrambled_email'])
      expect(row.scrambled_email).toMatch(/^[0-9a-f]{64}$/)
    }
    // Without the secret key, nobody can check whether an email is on the list.
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email))).toString('hex')
    expect(data!.map((row) => row.scrambled_email)).not.toContain(digest)
  })

  test('does nothing if the name is not the one from the preview, or nobody has that id', async () => {
    const { person, name } = await memberWithContactDetails('11 11 11 11')
    const { id } = (await person.auth.getUser()).data.user!

    expect((await remove(id, 'En Anden')).error?.message).toBe('name_does_not_match')
    expect((await remove(crypto.randomUUID(), name)).error?.message).toBe('member_not_found')

    expect((await person.from('my_profile').select()).data).toMatchObject([{ name }])
  })
})

describe('only the owner', () => {
  test('can preview or remove, or read the scrambled emails or their key', async () => {
    const { person, name } = await memberWithContactDetails('11 11 11 11')
    const { id } = (await person.auth.getUser()).data.user!

    for (const someone of [visitor(), await signedInMember(), person]) {
      expect((await someone.rpc('preview_removal', { search: name })).error?.code).toBe('42501')
      expect((await someone.rpc('remove_member', { member_id: id, name })).error?.code).toBe('42501')
      expect((await someone.rpc('scrambled_email', { email: 'a@example.com' })).error?.code).toBe('42501')
      expect((await someone.from('removed_emails').select()).error?.code).toBe('42501')
      expect((await someone.schema('vault').from('decrypted_secrets').select()).error).not.toBeNull()
    }
    expect((await person.from('my_profile').select()).data).toHaveLength(1)
  })

  test('and never through GitHub, where the logs are public', () => {
    for (const folder of ['.github', 'scripts']) {
      for (const file of readdirSync(folder, { recursive: true, withFileTypes: true })) {
        if (!file.isFile()) continue
        const path = join(file.parentPath, file.name)
        expect(readFileSync(path, 'utf8'), path).not.toMatch(/remove_member|preview_removal/)
      }
    }
  })
})
