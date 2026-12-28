import { beforeAll, beforeEach, describe, expect, inject, test, vi, afterEach } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import worker from '../../worker/index'
import { connect } from '../made-up-people'
import { makePhone } from '../push'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, bookedTrip, cancel, cancelled, drives, leave, memberWithContactDetails, post, type Person } from './trips'

// The clean-up covers everyone's trips and accounts, so this file runs alone. See vitest.config.ts.

const database = inject('database')
const owner = connect(database, database.secretKey)
const sender = await makeSenderKeys()
const settings = { SUPABASE_URL: database.url, SUPABASE_PUBLISHABLE_KEY: database.publicKey, ...sender.secrets }

beforeAll(async () => {
  const { error } = await owner.from('sender').upsert(sender.row)
  if (error) throw error
})

let time: string
/** Every email that Brevo was asked to send in this test. */
let emails: { to: [{ email: string }]; subject: string; htmlContent: string; textContent: string }[]
let emailService: () => Response
/** Everything sent to Sentry in this test. */
let reports: string[]
const at = (moment: string) => {
  time = moment
  setClock(moment)
}

beforeEach(() => {
  at('2027-01-04T06:00:00+01:00')
  const realFetch = globalThis.fetch
  emails = []
  emailService = () => Response.json({ messageId: 'made-up' }, { status: 201 })
  reports = []
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    if (url.startsWith('https://api.brevo.com/')) {
      if (init.method === 'POST') emails.push(JSON.parse(String(init.body)))
      return emailService()
    }
    if (url.startsWith('https://reports.example.com/')) {
      reports.push(String(init.body))
      return new Response('{}')
    }
    const headers = new Headers(init.headers)
    headers.set('x-test-clock', time)
    return realFetch(input, { ...init, headers })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const withEmail = {
  ...settings,
  VERSION: 'live',
  BREVO_API_KEY: 'made-up-key',
  APP_ADDRESS: 'https://svendborgturen.example.com',
  SENTRY_DSN: 'https://made-up-key@reports.example.com/42',
}

/** What Cloudflare does at 17 minutes past 1, 7, 13 and 19, UTC. */
const runAt = (hour: string, changes: object = {}) =>
  worker.scheduled(
    { cron: '17 1,7,13,19 * * *', scheduledTime: Date.parse(`2027-01-04T${hour}:17:00Z`) },
    { ...settings, ...changes },
  )
const cleanUp = (changes: object = {}) => runAt('01', changes)

/** Everything the database has about a trip. Members can't read it, so this uses the owner's key. */
async function savedAbout(trip_id: string) {
  const { data, error } = await owner.from('trips').select('*, bookings(*), trip_news(*), messages(*)').eq('id', trip_id).single()
  if (error) throw error
  return data
}

const idOf = async (person: Person) => (await person.auth.getUser()).data.user!.id

describe('a trip', () => {
  test('loses everything personal 30 days after departure, and keeps what statistics need', async () => {
    const [driver, passenger, second, onlyAlerted] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
      signedInMember(),
      signedInMember(),
    ])
    await onlyAlerted.rpc('connect_phone', makePhone().connection)
    await post(driver.person)
    const [{ id }] = (await drives(driver.person)).data!
    await book(passenger.person, id)
    await book(second, id)
    await leave(second, id, 'Ring til mig på 33 33 33 33.')
    const people = await Promise.all([driver.person, passenger.person, second, onlyAlerted].map(idOf))

    // The trip departed on 4 January at 7:30.
    at('2027-02-03T07:29:00+01:00')
    const before = await savedAbout(id)
    await cleanUp()
    expect(await savedAbout(id)).toEqual(before)
    // It is a fair test only if everyone is there to begin with.
    for (const person of people) expect(JSON.stringify(before)).toContain(person)

    at('2027-02-03T07:30:00+01:00')
    await cleanUp()
    const after = await savedAbout(id)
    expect(after).toEqual({
      id,
      direction: 'to_nyborg',
      departs_at: '2027-01-04T06:30:00+00:00',
      street: 'Møllergade',
      town: '5700 Svendborg',
      seats: 3,
      is_cancelled: false,
      driver_id: null,
      house_number: null,
      bookings: [{ id: expect.any(Number), trip_id: id, passenger_id: null }],
      trip_news: [],
      messages: [],
    })

    await cleanUp()
    expect(await savedAbout(id)).toEqual(after)
  })
  test('that was cancelled still says so, without what the driver wrote', async () => {
    const { id, driver } = await bookedTrip()
    await cancel(driver, id, 'Ring til mig på 12 34 56 78.')

    at('2027-02-03T07:30:00+01:00')
    await cleanUp()

    expect(await savedAbout(id)).toMatchObject({
      is_cancelled: true,
      driver_id: null,
      bookings: [{ passenger_id: null }],
      trip_news: [],
      messages: [],
    })
  })

  test('is still in the statistics, with its passengers', async () => {
    const [, { id, driver }] = await Promise.all([bookedTrip(), bookedTrip()])
    await cancel(driver, id)
    at('2027-02-03T07:30:00+01:00')
    const statistics = async () => {
      const { data, error } = await owner.from('statistics').select()
      if (error) throw error
      return data
    }
    const before = await statistics()
    const { trips_posted, trips_cancelled, seats_booked } = before.find(
      ({ month, direction }) => month === '2027-01' && direction === 'to_nyborg',
    )!
    // It is a fair test only if there is something to lose.
    expect(Math.min(trips_posted, trips_cancelled, seats_booked)).toBeGreaterThan(0)

    await cleanUp()

    expect(await savedAbout(id)).toMatchObject({ driver_id: null })
    expect(await statistics()).toEqual(before)
  })

  test('is cleaned also when the driver has deleted their account', async () => {
    const { id, driver, passenger } = await bookedTrip()
    at('2027-01-05T06:00:00+01:00')
    await driver.rpc('delete_my_account')
    expect(JSON.stringify(await savedAbout(id))).toContain(await idOf(passenger))

    at('2027-02-03T07:30:00+01:00')
    await cleanUp()

    expect(await savedAbout(id)).toMatchObject({ bookings: [{ passenger_id: null }], trip_news: [], messages: [] })
  })

  test('that has not departed is left alone', async () => {
    const { id, driver, passenger } = await bookedTrip({ day: '2027-03-01' })
    await cancel(driver, id, 'Bilen er i stykker.')

    at('2027-02-28T07:30:00+01:00')
    await cleanUp()

    expect((await cancelled(passenger)).data).toMatchObject([{ message: 'Bilen er i stykker.', contacts: [{}] }])
  })
})

describe('an account', () => {
  // Years ahead, because Supabase saves the real time when the people in these tests sign in.
  const lastUsed = '2040-03-01T12:00:00+01:00'
  const dayBefore = '2042-02-28T23:59:00+01:00'
  const twoYearsLater = '2042-03-01T00:00:00+01:00'

  async function memberWhoStopped() {
    const member = await signedInMember()
    at(lastUsed)
    await openApp(member)
    return { member, id: await idOf(member) }
  }

  async function openApp(member: Person) {
    const { error } = await member.rpc('app_opened')
    if (error) throw error
  }

  async function toWarn(id: string) {
    const { data, error } = await owner.from('accounts_to_warn').select().eq('id', id)
    if (error) throw error
    return data
  }

  /** What must be saved once the email service has taken the warning. */
  async function warned(account_id: string) {
    const { error } = await owner.from('unused_account_warnings').insert({ account_id })
    if (error) throw error
  }

  const exists = async (id: string) => (await owner.auth.admin.getUserById(id)).data.user !== null

  test('is to be warned once nobody has used it for two years, and only one time', async () => {
    const { member, id } = await memberWhoStopped()

    at(dayBefore)
    expect(await toWarn(id)).toEqual([])

    at(twoYearsLater)
    expect(await toWarn(id)).toEqual([{ id, email: (await member.auth.getUser()).data.user!.email }])

    await warned(id)
    expect(await toWarn(id)).toEqual([])
  })

  test('is never deleted when the warning has not been sent', async () => {
    const { id } = await memberWhoStopped()

    at('2060-01-01T12:00:00+01:00')
    await cleanUp()

    expect(await exists(id)).toBe(true)
    expect(await toWarn(id)).toHaveLength(1)
  })

  test('is deleted 30 days after the warning, and not before', async () => {
    const [{ id }, { id: someoneElse }] = [await memberWhoStopped(), await memberWhoStopped()]
    at('2042-03-01T12:00:00+01:00')
    await warned(id)

    // Summer time began in between, so 30 days end an hour later on the clock.
    at('2042-03-31T12:59:00+02:00')
    await cleanUp()
    expect(await exists(id)).toBe(true)

    at('2042-03-31T13:00:00+02:00')
    await cleanUp()
    expect(await exists(id)).toBe(false)
    expect((await owner.from('members').select().eq('id', id)).data).toEqual([])
    expect(await exists(someoneElse)).toBe(true)

    await cleanUp()
  })

  test('is kept when the member opens the app after the warning, and is warned again two years after that', async () => {
    const { member, id } = await memberWhoStopped()
    at(twoYearsLater)
    await warned(id)
    at('2042-03-30T12:00:00+02:00')
    await openApp(member)

    at('2042-04-15T12:00:00+02:00')
    await cleanUp()
    expect(await exists(id)).toBe(true)

    at('2044-03-30T12:00:00+02:00')
    await cleanUp()
    expect(await exists(id)).toBe(true)
    expect(await toWarn(id)).toHaveLength(1)
  })

  test('counts as used on the day of the last sign-in, also if it never got a name', async () => {
    const id = await idOf(await signedInWithoutDetails())
    const signIn = new Date((await owner.auth.admin.getUserById(id)).data.user!.last_sign_in_at!)
    const twoYearsAnd = (days: number) => {
      const day = new Date(signIn)
      day.setUTCFullYear(day.getUTCFullYear() + 2, day.getUTCMonth(), day.getUTCDate() + days)
      return day.toISOString()
    }

    at(twoYearsAnd(-1))
    expect(await toWarn(id)).toEqual([])
    at(twoYearsAnd(1))
    expect(await toWarn(id)).toHaveLength(1)

    await warned(id)
    at(twoYearsAnd(31))
    await cleanUp()
    expect(await exists(id)).toBe(false)
  })
})

describe('the warning before an unused account is deleted', () => {
  const twoYearsLater = '2042-03-01T12:00:00+01:00'

  /** Someone who stopped using the app two years ago, and the only one who has not been warned yet. */
  async function memberToWarn() {
    const member = await signedInMember()
    at('2040-03-01T12:00:00+01:00')
    await member.rpc('app_opened')
    const { id, email } = (await member.auth.getUser()).data.user!
    at(twoYearsLater)
    const { data } = await owner.from('accounts_to_warn').select('id').neq('id', id)
    const { error } = await owner.from('unused_account_warnings').insert(data!.map(({ id }) => ({ account_id: id })))
    if (error) throw error
    return { id, email }
  }

  const warnedAt = async (id: string) =>
    (await owner.from('unused_account_warnings').select().eq('account_id', id)).data!.map(({ sent_at }) => Date.parse(sent_at))

  test('is emailed once, and says when it happens, how to keep the account and why they got it', async () => {
    const { id, email } = await memberToWarn()

    await cleanUp(withEmail)

    expect(emails).toMatchObject([{ to: [{ email }], subject: 'Vi sletter snart din profil i Svendborgturen' }])
    for (const words of [emails[0]!.htmlContent, emails[0]!.textContent]) {
      expect(words).toContain('mandag 31. marts')
      expect(words).toContain('https://svendborgturen.example.com')
      expect(words).toContain('Du får denne e-mail, fordi')
    }
    expect(await warnedAt(id)).toEqual([Date.parse(twoYearsLater)])

    await cleanUp(withEmail)
    expect(emails).toHaveLength(1)
  })

  test('that the email service refuses does not count, warns the owner, and is tried again the next night', async () => {
    const { id, email } = await memberToWarn()
    emailService = () => new Response(null, { status: 500 })

    await expect(cleanUp(withEmail)).rejects.toThrow('500')

    expect(await warnedAt(id)).toEqual([])
    expect(reports.join()).toContain('emails_failing')
    expect(reports.join()).not.toContain(email)
    // The rest of the clean-up is not held back.
    expect(Date.parse((await owner.from('jobs').select().eq('name', 'clean_up').single()).data!.finished_at)).toBe(Date.parse(time))

    emailService = () => new Response(null, { status: 201 })
    at('2042-03-02T02:17:00+01:00')
    await cleanUp(withEmail)
    expect(await warnedAt(id)).toHaveLength(1)
  })

  test('is not sent from the test version to an address that the owner has not allowed', async () => {
    const { id } = await memberToWarn()

    await cleanUp({ ...withEmail, VERSION: 'test', ALLOWED_EMAILS: 'owner@example.com' })

    expect(emails).toEqual([])
    expect(await warnedAt(id)).toEqual([])
  })

  test('waits until the owner has added the key', async () => {
    const { id } = await memberToWarn()

    await cleanUp()

    expect(await warnedAt(id)).toEqual([])
  })

  test('is not for others to ask about or to mark as sent', async () => {
    const member = await signedInMember()
    for (const person of [visitor(), member]) {
      for (const [operation, values] of [
        ['accounts_to_email', { most: 10 }],
        ['accounts_warned', { accounts: [await idOf(member)] }],
      ] as const) {
        const { error } = await person.rpc(operation, { sender_key: 'guess', ...values })
        expect(error?.message).toMatch(/sender_unknown|permission denied/)
      }
    }
  })
})

test('the owner is warned when the email service no longer takes our key', async () => {
  emailService = () => Response.json({ code: 'unauthorized' }, { status: 401 })

  await expect(cleanUp(withEmail)).rejects.toThrow('401 unauthorized')

  expect(reports.join()).toContain('emails_failing')
})

describe('the clean-up', () => {
  test('runs at night only', async () => {
    const { id } = await bookedTrip()
    at('2027-02-10T12:00:00+01:00')

    for (const hour of ['07', '13', '19']) await runAt(hour)
    expect(await savedAbout(id)).not.toMatchObject({ driver_id: null })

    await runAt('01')
    expect(await savedAbout(id)).toMatchObject({ driver_id: null })
  })

  test('is reported as late when it has been missed for two nights', async () => {
    const isLate = async () => {
      const { data, error } = await visitor().rpc('problems_to_report', { sender_key: sender.secrets.SENDER_KEY })
      if (error) throw error
      return data.some(({ job }: { job: string }) => job === 'clean_up')
    }
    at('2027-03-01T02:17:00+01:00')
    await cleanUp()

    at('2027-03-03T02:17:00+01:00')
    expect(await isLate()).toBe(false)
    at('2027-03-03T03:17:00+01:00')
    expect(await isLate()).toBe(true)
    await cleanUp()
    expect(await isLate()).toBe(false)
  })

  test('forgets who booked with whom after 7 days', async () => {
    const { driver } = await bookedTrip()
    const noted = async () => (await owner.from('recent_drivers').select().eq('driver_id', await idOf(driver))).data

    at('2027-01-11T05:59:00+01:00')
    await cleanUp()
    expect(await noted()).toHaveLength(1)
    at('2027-01-11T06:00:00+01:00')
    await cleanUp()
    expect(await noted()).toEqual([])
  })

  test('forgets which accounts were closed when no backup is old enough to have them', async () => {
    const id = await idOf(await signedInWithoutDetails())
    await owner.auth.admin.deleteUser(id)
    const closedAt = Date.parse('2027-01-20T12:00:00Z')
    await owner.from('closed_accounts').update({ closed_at: new Date(closedAt).toISOString() }).eq('id', id)
    const noted = async () => (await owner.from('closed_accounts').select().eq('id', id)).data
    const daysLater = (days: number) => at(new Date(closedAt + days * 24 * 60 * 60_000).toISOString())

    daysLater(31)
    await cleanUp()
    expect(await noted()).toHaveLength(1)

    daysLater(36)
    await cleanUp()
    expect(await noted()).toEqual([])
  })

  test('of trips is kept, and reported as unfinished, when the accounts can not be cleaned up', async () => {
    const { id } = await bookedTrip()
    at('2027-03-10T02:17:00+01:00')
    const withClock = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) =>
      String(input).endsWith('/delete_unused_accounts') ? new Response(null, { status: 500 }) : withClock(input, init),
    )

    await expect(cleanUp()).rejects.toThrow('delete_unused_accounts')

    expect(await savedAbout(id)).toMatchObject({ driver_id: null })
    const { data } = await owner.from('jobs').select().eq('name', 'clean_up').single()
    expect(Date.parse(data!.finished_at)).toBeLessThan(Date.parse(time))
  })

  test('waits until the first release has made the keys', async () => {
    const withoutKey = { ...settings, SENDER_KEY: undefined }
    const night = { cron: '17 1,7,13,19 * * *', scheduledTime: Date.parse('2027-01-04T01:17:00Z') }

    await expect(worker.scheduled(night, withoutKey)).resolves.toBeUndefined()
  })

  test('can not be run by members or visitors, who can not see who is unused either', async () => {
    const member = await signedInMember()
    for (const person of [visitor(), member]) {
      for (const operation of ['clean_up_trips', 'delete_unused_accounts']) {
        expect((await person.rpc(operation, { sender_key: 'guess' })).error?.message).toMatch(/sender_unknown|permission denied/)
      }
      for (const closed of ['unused_accounts', 'accounts_to_warn', 'unused_account_warnings']) {
        expect((await person.from(closed).select()).error?.code).toBe('42501')
      }
      const warning = { account_id: await idOf(member) }
      expect((await person.from('unused_account_warnings').insert(warning)).error?.code).toBe('42501')
    }
    expect((await visitor().rpc('app_opened')).error?.code).toBe('42501')
  })
})
