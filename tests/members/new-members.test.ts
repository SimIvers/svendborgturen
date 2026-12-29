import { afterEach, beforeAll, beforeEach, describe, expect, inject, test, vi } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import worker from '../../worker/index'
import { connect } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'

// The email to the owner about each new member, see docs/emails.md. Everyone who signs up counts, so this file runs
// alone. See vitest.config.ts.

const database = inject('database')
const owner = connect(database, database.secretKey)
const sender = await makeSenderKeys()
const settings = {
  SUPABASE_URL: database.url,
  SUPABASE_PUBLISHABLE_KEY: database.publicKey,
  ...sender.secrets,
  VERSION: 'live',
  BREVO_API_KEY: 'made-up-key' as string | undefined,
  SENTRY_DSN: 'https://made-up-key@reports.example.com/42',
}

let time: string
/** Every email that Brevo was asked to send in this test. */
let emails: { sender: { name: string }; to: { email: string }[]; subject: string; htmlContent: string; textContent: string }[]
let emailService: () => Response
/** Everything sent to Sentry in this test. */
let reports: string[]
/** Operations that the database doesn't answer in this test. */
let broken: string[]
const at = (moment: string) => {
  time = moment
  setClock(moment)
}

beforeAll(async () => {
  const { error } = await owner.from('sender').upsert(sender.row)
  if (error) throw error
})

beforeEach(async () => {
  // Those who signed up in other tests.
  for (const { error } of [
    await owner.from('new_members').delete().gte('id', 0),
    await owner.from('owner_emails').delete().gte('day', '2000-01-01'),
  ]) {
    if (error) throw error
  }
  at('2034-01-04T12:07:00+01:00')
  emails = []
  emailService = () => Response.json({ messageId: 'made-up' }, { status: 201 })
  reports = []
  broken = []
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.startsWith('https://api.brevo.com/')) {
      emails.push(JSON.parse(String(init.body)))
      return emailService()
    }
    if (url.startsWith('https://reports.example.com/')) {
      reports.push(String(init.body))
      return new Response('{}')
    }
    if (broken.some((operation) => url.endsWith(`/${operation}`))) return new Response(null, { status: 500 })
    const headers = new Headers(init.headers)
    headers.set('x-test-clock', time)
    return realFetch(input, { ...init, headers })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/** What Cloudflare does every minute. */
const run = (changes: Partial<typeof settings> = {}) =>
  worker.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, { ...settings, ...changes })

/** Lets the minutes pass, with a run in each. */
async function minutes(count: number) {
  for (let minute = 0; minute < count; minute++) {
    at(new Date(Date.parse(time) + 60_000).toISOString())
    await run()
  }
}

async function countMembers() {
  const { count, error } = await owner.from('members').select('*', { count: 'exact', head: true })
  if (error) throw error
  return count!
}

const signUp = (count: number) => Promise.all(Array.from({ length: count }, () => signedInMember()))

describe('when someone has finished signing up', () => {
  test('the owner gets one email that says how many members there are', async () => {
    const members = (await countMembers()) + 1
    await signedInMember()

    await run()
    await minutes(2)

    expect(emails).toHaveLength(1)
    expect(emails[0]).toMatchObject({
      sender: { name: 'Svendborgturen' },
      to: [{ email: 'hej@svendborgturen.dk' }],
      subject: `Nyt medlem: I er nu ${members}`,
    })
    for (const words of [emails[0]!.htmlContent, emails[0]!.textContent]) {
      expect(words).toContain('Et nyt medlem har oprettet en profil.')
      expect(words).toContain(`Svendborgturen har nu ${members} medlemmer.`)
    }
  })

  test('the email does not say who it is', async () => {
    const member = await signedInMember('Asta Hemmelig')
    const { email } = (await member.auth.getUser()).data.user!

    await run()

    expect(emails).toHaveLength(1)
    // The names of the fields in the database, and everything the member wrote.
    for (const detail of ['Asta', 'Hemmelig', email!, '12345678', '12 34 56 78']) {
      expect(JSON.stringify(emails)).not.toContain(detail)
    }
  })

  test('there is one email for each, also when several sign up at once', async () => {
    const before = await countMembers()
    await signUp(3)

    await run()
    await minutes(3)

    expect(emails.map(({ subject }) => subject)).toEqual([1, 2, 3].map((more) => `Nyt medlem: I er nu ${before + more}`))
  })

  test('the test version tells the owner too, under its own name', async () => {
    await signedInMember()

    await run({ VERSION: 'test' })

    expect(emails).toMatchObject([{ sender: { name: 'SvendborgTest' }, to: [{ email: 'hej@svendborgturen.dk' }] }])
  })
})

test('someone who has not finished signing up does not count', async () => {
  await signedInWithoutDetails()

  await run()

  expect(emails).toEqual([])
})

test('after 20 emails in a day, the rest come in one email when the day is over, so that codes can still be sent', async () => {
  await signUp(23)
  await minutes(25)
  expect(emails).toHaveLength(20)

  at('2034-01-04T23:59:00+01:00')
  await run()
  expect(emails).toHaveLength(20)

  at('2034-01-05T00:00:00+01:00')
  await run()
  await minutes(2)
  expect(emails).toHaveLength(21)
  const members = await countMembers()
  expect(emails[20]!.subject).toBe(`3 nye medlemmer: I er nu ${members}`)
  expect(emails[20]!.textContent).toContain('3 nye medlemmer har oprettet en profil.')

  // The new day has its own 20.
  await signedInMember()
  await run()
  expect(emails).toHaveLength(22)
}, 30_000)

describe('an email that the email service does not take', () => {
  test('is tried again after 10 minutes, and the owner is warned', async () => {
    await signedInMember()
    emailService = () => Response.json({ code: 'unauthorized' }, { status: 401 })

    await expect(run()).rejects.toThrow('401 unauthorized')
    expect(emails).toHaveLength(1)
    expect(reports.join()).toContain('emails_failing')

    emailService = () => new Response(null, { status: 201 })
    await minutes(9)
    expect(emails).toHaveLength(1)
    await minutes(2)
    expect(emails).toHaveLength(2)
  })

  test('is not sent every minute if the database never hears that it was sent', async () => {
    await signedInMember()
    broken = ['owner_told']

    await expect(run()).rejects.toThrow('owner_told')
    await minutes(9)

    expect(emails).toHaveLength(1)
  })
})

test('nothing is lost while the key for emails is missing', async () => {
  await signedInMember()

  await run({ BREVO_API_KEY: undefined })
  expect(emails).toEqual([])

  await run()
  expect(emails).toHaveLength(1)
})

test('is sent even if the notifications could not be', async () => {
  await signedInMember()
  broken = ['claim_notifications']

  await expect(run()).rejects.toThrow('claim_notifications')

  expect(emails).toHaveLength(1)
})

test('is not for others to ask about or to mark as sent', async () => {
  for (const person of [visitor(), await signedInMember()]) {
    for (const [operation, values] of [
      ['new_members_to_tell', {}],
      ['owner_told', { told: [1] }],
    ] as const) {
      const { error } = await person.rpc(operation, { sender_key: 'a guess', ...values })
      expect(error?.message).toMatch(/sender_unknown|permission denied/)
    }
    for (const closed of ['new_members', 'owner_emails']) {
      expect((await person.from(closed).select()).error?.code).toBe('42501')
    }
  }
})
