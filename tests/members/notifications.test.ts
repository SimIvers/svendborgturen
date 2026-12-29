import { createPublicKey, createVerify, randomUUID } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, inject, test, vi } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import worker from '../../worker/index'
import { connect, madeUpName } from '../made-up-people'
import { makePhone, type Notice, type Phone } from '../push'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { book, cancel, change, drives, find, leave, post, type Person } from './trips'

const database = inject('database')
// New ones in every run, made in the same way as in a release.
const sender = await makeSenderKeys()
const settings = {
  SUPABASE_URL: database.url,
  SUPABASE_PUBLISHABLE_KEY: database.publicKey,
  ...sender.secrets,
  VERSION: 'test',
  RELEASE: 'made-up-release',
  SENTRY_DSN: 'https://made-up-key@reports.example.com/42',
}

interface Push {
  phone: string
  headers: Headers
  body: Buffer
}
/** Everything sent to phones in this test. */
let pushes: Push[]
/** What the phones' notification service answers. */
let answer: (phone: string) => Response | Promise<Response>
let time: string
/** Everything sent to Sentry in this test. */
let reports: { url: string; body: string }[]
/** Lets a test decide what the database answers. */
let databaseAnswer: ((url: string) => Response | undefined) | undefined

const at = (moment: string) => {
  time = moment
  setClock(moment)
}

const owner = connect(database, database.secretKey)

beforeAll(async () => {
  const { error } = await owner.from('sender').upsert(sender.row)
  if (error) throw error
})

beforeEach(async () => {
  // The phones of earlier tests would get this test's alerts too.
  const { error } = await owner.from('phones').delete().not('id', 'is', null)
  if (error) throw error
  at('2027-01-04T06:00:00+01:00')
  // As if every regular job has just run.
  const jobs = await owner.from('jobs').update({ finished_at: time }).not('name', 'is', null)
  if (jobs.error) throw jobs.error
  pushes = []
  reports = []
  databaseAnswer = undefined
  answer = () => new Response(null, { status: 201 })
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.startsWith('https://reports.example.com/')) {
      reports.push({ url, body: String(init.body) })
      return new Response('{}')
    }
    if (url.startsWith(database.url)) {
      const madeUp = databaseAnswer?.(url)
      if (madeUp) return madeUp
      const headers = new Headers(init.headers)
      headers.set('x-test-clock', time)
      return realFetch(input, { ...init, headers })
    }
    pushes.push({ phone: url, headers: new Headers(init.headers), body: Buffer.from(init.body as Uint8Array) })
    return answer(url)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** What Cloudflare does every minute. */
const runSender = () => worker.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, settings)

/** What Cloudflare does four times a day. */
const runDaytimeJob = () => worker.scheduled({ cron: '17 1,7,13,19 * * *', scheduledTime: Date.parse(time) }, settings)

/** Someone has posted a trip, but this phone's service refuses every message until answer is changed. */
async function refusingPhone() {
  const { phone } = await memberWithPhone()
  answer = (url) => new Response(null, { status: url === phone.connection.endpoint ? 500 : 201 })
  await postAs(madeUpName())
}

/** The program runs at these minutes past six. */
async function runAt(...minutes: number[]) {
  for (const minute of minutes) {
    at(`2027-01-04T06:${String(minute).padStart(2, '0')}:00+01:00`)
    await runSender().catch(() => {})
  }
}

/** The problems reported to Sentry. A report is three lines: about the sending, about the kind, and the problem. */
const problems = () =>
  reports.filter(({ url }) => url.includes('/envelope/')).map(({ body }) => JSON.parse(body.split('\n')[2]!))

async function memberWithPhone() {
  const member = await signedInMember()
  const phone = makePhone()
  const { error } = await member.rpc('connect_phone', phone.connection)
  if (error) throw error
  return { member, phone }
}

/** Everything a phone was told. */
const received = (phone: Phone): Notice[] =>
  pushes.filter((push) => push.phone === phone.connection.endpoint).map((push) => phone.read(push.body))

/** What a phone was told about trips by this driver. */
const told = (phone: Phone, driver: string) => received(phone).filter((notice) => notice.body.includes(driver))

async function postAs(name: string, changes: object = {}) {
  const driver = await signedInMember(name)
  const { error } = await post(driver, changes)
  if (error) throw error
  return driver
}

const setAlerts = (member: Person, is_on: boolean) => member.rpc('set_new_trip_alerts', { is_on })

describe('a new-trip alert', () => {
  test('tells what is needed to decide, without the house number, and opens the trip', async () => {
    const { member, phone } = await memberWithPhone()
    const name = madeUpName()

    await postAs(name)
    await runSender()

    const trip = (await find(member, name)).data![0]
    expect(told(phone, name)).toEqual([
      {
        title: 'Ny tur til Nyborg',
        body: `Mandag 4. januar kl. 07.30, ankomst ca. 08.10\nMøllergade, 5700 Svendborg\n${name} kører, 3 ledige pladser`,
        open: `/find-ture?tur=${trip.id}`,
        tag: expect.any(String),
      },
    ])
  })

  test('says which way the trip goes', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()

    await postAs(name, { direction: 'from_nyborg', departure: '17:15', seats: 1 })
    await runSender()

    expect(told(phone, name)).toMatchObject([
      { title: 'Ny tur til Svendborg', body: expect.stringMatching(/17\.15.*17\.55[^]*1 ledig plads$/) },
    ])
  })

  test('goes to every phone of everyone with alerts on, but not to the driver', async () => {
    const [driver, other, third] = await Promise.all([memberWithPhone(), memberWithPhone(), memberWithPhone()])
    const secondPhone = makePhone()
    await other.member.rpc('connect_phone', secondPhone.connection)
    await driver.member.rpc('update_my_profile', { name: 'Prøve Chauffør', phone: '12 34 56 78' })

    await post(driver.member)
    await runSender()

    for (const phone of [other.phone, secondPhone, third.phone]) expect(told(phone, 'Prøve Chauffør')).toHaveLength(1)
    expect(told(driver.phone, 'Prøve Chauffør')).toEqual([])
  })

  test('is only for those who want it, also when they change their mind before it is sent', async () => {
    const [off, late, backOn] = await Promise.all([memberWithPhone(), memberWithPhone(), memberWithPhone()])
    await Promise.all([setAlerts(off.member, false), setAlerts(backOn.member, false)])
    await setAlerts(backOn.member, true)
    const name = madeUpName()

    await postAs(name)
    await setAlerts(late.member, false)
    await runSender()

    expect(told(off.phone, name)).toEqual([])
    expect(told(late.phone, name)).toEqual([])
    expect(told(backOn.phone, name)).toHaveLength(1)
  })

  test('is not saved when the trip is refused', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    const driver = await postAs(name)
    await runSender()

    expect((await post(driver)).error?.message).toBe('trip_overlaps')
    await runSender()

    expect(told(phone, name)).toHaveLength(1)
  })

  test('is not sent once the trip is cancelled, while alerts about the driver’s other trips are', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    const driver = await postAs(name)
    await post(driver, { day: '2027-01-05' })

    await cancel(driver, (await drives(driver)).data![0].id)
    await runSender()

    expect(told(phone, name)).toMatchObject([{ body: expect.stringContaining('Tirsdag 5. januar') }])
  })

  test('is not sent once the trip has departed', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)

    at('2027-01-04T07:30:00+01:00')
    await runSender()

    expect(told(phone, name)).toEqual([])
  })
})

describe('a notification about a member’s own trip', () => {
  /** Has turned new-trip alerts off, which must never stop these. */
  async function memberWithoutAlerts() {
    const { member, phone } = await memberWithPhone()
    const name = madeUpName()
    await member.rpc('update_my_profile', { name, phone: '12 34 56 78' })
    await setAlerts(member, false)
    return { member, phone, name }
  }

  async function postedBy(driver: Person, changes: object = {}) {
    const { error } = await post(driver, changes)
    if (error) throw error
    return (await drives(driver)).data!.at(-1)!.id as string
  }

  /** A trip with one passenger. The driver has already heard about the booking. */
  async function sharedTrip(changes: object = {}) {
    const [driver, passenger, stranger] = await Promise.all([
      memberWithoutAlerts(),
      memberWithoutAlerts(),
      memberWithoutAlerts(),
    ])
    const id = await postedBy(driver.member, changes)
    await done(book(passenger.member, id))
    await runSender()
    pushes = []
    return { id, driver, passenger, stranger }
  }

  /** Fails the test here if the operation is refused. */
  async function done(operation: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await operation
    if (error) throw error
  }

  test('tells the driver when someone books, and nobody else', async () => {
    const [driver, first, second] = await Promise.all([
      memberWithoutAlerts(),
      memberWithoutAlerts(),
      memberWithoutAlerts(),
    ])
    const id = await postedBy(driver.member)
    await done(book(first.member, id))
    await runSender()
    pushes = []

    await done(book(second.member, id))
    await runSender()

    expect(received(driver.phone)).toEqual([
      {
        title: `${second.name} har booket en plads`,
        body: 'Din tur til Nyborg\nMandag 4. januar kl. 07.30\n1 ledig plads',
        open: '/mine-ture',
        tag: expect.any(String),
      },
    ])
    expect(pushes).toHaveLength(1)
  })

  test('tells the driver when someone leaves, with their message, and nobody else', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip({ direction: 'from_nyborg' })
    await done(book(stranger.member, id))
    await runSender()
    pushes = []

    await done(leave(passenger.member, id, 'Mit møde er aflyst.'))
    await runSender()

    expect(received(driver.phone)).toEqual([
      {
        title: `${passenger.name} har afmeldt sig`,
        body: 'Din tur til Svendborg\nMandag 4. januar kl. 07.30\nBesked: Mit møde er aflyst.\n2 ledige pladser',
        open: '/mine-ture',
        tag: expect.any(String),
      },
    ])
    expect(pushes).toHaveLength(1)
  })

  test('tells the passengers the new time and place, with the house number, and nobody else', async () => {
    const { id, driver, passenger } = await sharedTrip()
    const elsewhere = { street: 'Bergmannsvej', house_number: '4A', town: 'Thurø, 5700 Svendborg' }

    await done(change(driver.member, id, { departure: '09:15', ...elsewhere }))
    await runSender()

    expect(received(passenger.phone)).toEqual([
      {
        title: 'Din tur til Nyborg er ændret',
        body: `Mandag 4. januar kl. 09.15, ankomst ca. 09.55\nBergmannsvej 4A, Thurø, 5700 Svendborg\nChauffør: ${driver.name}`,
        open: '/mine-ture',
        tag: expect.any(String),
      },
    ])
    expect(pushes).toHaveLength(1)
  })

  test('leaves the house number out until 24 hours before departure', async () => {
    const { driver, passenger } = await sharedTrip()
    await done(post(driver.member, { day: '2027-01-06' }))
    const { id } = (await drives(driver.member)).data![1]
    await done(book(passenger.member, id))
    await runSender()
    pushes = []

    await done(change(driver.member, id, { day: '2027-01-06', street: 'Kullinggade' }))
    await runSender()

    expect(received(passenger.phone)).toMatchObject([{ body: expect.stringContaining('\nKullinggade, 5700 Svendborg\n') }])
  })

  test.each([
    ['time', { departure: '07:35' }],
    ['house number', { house_number: '14' }],
    ['street', { street: 'Kullinggade' }],
    ['town', { town: '5881 Skårup' }],
  ])('is sent when only the %s changes', async (_, changes) => {
    const { id, driver, passenger } = await sharedTrip()

    await done(change(driver.member, id, changes))
    await runSender()

    expect(received(passenger.phone)).toHaveLength(1)
  })

  test('is not sent when only the seats change, or nothing at all', async () => {
    const { id, driver } = await sharedTrip()

    await done(change(driver.member, id, { seats: 5 }))
    await done(change(driver.member, id, { seats: 5 }))
    await runSender()

    expect(pushes).toEqual([])
  })

  test('says when the new time overlaps another trip the passenger is on, and only then', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip()
    await done(book(stranger.member, id))
    await postedBy(passenger.member, { departure: '09:00' })
    await runSender()
    pushes = []
    const overlap = 'Den overlapper nu en anden af dine ture.'

    // It arrives exactly when the other trip departs.
    await done(change(driver.member, id, { departure: '08:20' }))
    await runSender()
    expect(received(passenger.phone).map(({ body }) => body.includes(overlap))).toEqual([false])

    await done(change(driver.member, id, { departure: '08:21' }))
    await runSender()
    expect(received(passenger.phone).map(({ body }) => body.includes(overlap))).toEqual([false, true])
    expect(received(stranger.phone).map(({ body }) => body.includes(overlap))).toEqual([false, false])
  })

  test('tells everyone on the trip when it is cancelled, with the driver’s message, and nobody else', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip()
    const leaver = await memberWithoutAlerts()
    await done(book(leaver.member, id))
    await done(leave(leaver.member, id))
    await done(book(stranger.member, id))
    await runSender()
    pushes = []

    await done(cancel(driver.member, id, 'Bilen er gået i stykker.'))
    await runSender()

    const notice = {
      title: 'Din tur til Nyborg er aflyst',
      body: `Mandag 4. januar kl. 07.30\nBesked: Bilen er gået i stykker.\nChauffør: ${driver.name}`,
      open: '/mine-ture',
      tag: expect.any(String),
    }
    expect(received(passenger.phone)).toEqual([notice])
    expect(received(stranger.phone)).toEqual([notice])
    expect(pushes).toHaveLength(2)
  })

  test('tells the passengers when the driver deletes their account, but not who it was', async () => {
    const { driver, passenger } = await sharedTrip()

    await done(driver.member.rpc('delete_my_account'))
    await runSender()

    expect(received(passenger.phone)).toEqual([
      {
        title: 'Din tur til Nyborg er aflyst',
        body: 'Mandag 4. januar kl. 07.30',
        open: '/mine-ture',
        tag: expect.any(String),
      },
    ])
    expect(pushes).toHaveLength(1)
  })

  test('tells the driver when a passenger deletes their account, but not who it was', async () => {
    const { driver, passenger } = await sharedTrip()

    await done(passenger.member.rpc('delete_my_account'))
    await runSender()

    expect(received(driver.phone)).toEqual([
      {
        title: 'En passager har afmeldt sig',
        body: 'Din tur til Nyborg\nMandag 4. januar kl. 07.30\n3 ledige pladser',
        open: '/mine-ture',
        tag: expect.any(String),
      },
    ])
    expect(pushes).toHaveLength(1)
  })

  test('is still sent when the one who left deletes their account before it is', async () => {
    const { id, driver, passenger } = await sharedTrip()
    await done(leave(passenger.member, id, 'Mit møde er aflyst.'))

    await done(passenger.member.rpc('delete_my_account'))
    await runSender()

    expect(received(driver.phone)).toMatchObject([
      { title: 'En passager har afmeldt sig', body: expect.not.stringContaining('Besked') },
    ])
  })

  test('leaves out the message when there is none', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip()
    await done(book(stranger.member, id))
    await runSender()
    pushes = []

    await done(leave(stranger.member, id, ' '))
    await runSender()
    await done(cancel(driver.member, id))
    await runSender()

    expect(received(driver.phone)[0]!.body).toBe('Din tur til Nyborg\nMandag 4. januar kl. 07.30\n2 ledige pladser')
    expect(received(passenger.phone)[0]!.body).toBe(`Mandag 4. januar kl. 07.30\nChauffør: ${driver.name}`)
  })

  test('is not sent when the change is refused', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip({ seats: 1 })

    expect((await book(stranger.member, id)).error?.message).toBe('trip_full')
    expect((await leave(stranger.member, id)).error?.message).toBe('not_booked')
    expect((await leave(passenger.member, id, 'a'.repeat(201))).error?.message).toBe('message_too_long')
    expect((await change(driver.member, id, { day: '2027-01-05' })).error?.message).toBe('day_locked')
    expect((await cancel(passenger.member, id)).error?.message).toBe('trip_not_found')
    await runSender()

    expect(pushes).toEqual([])
  })

  test('that is out of date is never sent late', async () => {
    const { id, driver, passenger, stranger } = await sharedTrip()
    answer = () => new Response(null, { status: 503 })
    await done(book(stranger.member, id))
    await done(change(driver.member, id, { departure: '08:00' }))
    await expect(runSender()).rejects.toThrow()
    pushes = []
    answer = () => new Response(null, { status: 201 })

    await done(leave(stranger.member, id))
    await done(cancel(driver.member, id))
    at('2027-01-04T06:30:00+01:00')
    await runSender()

    // Not that the trip is changed, after hearing that it is cancelled. The driver knows that nobody is coming.
    expect(received(passenger.phone).map(({ title }) => title)).toEqual(['Din tur til Nyborg er aflyst'])
    expect(pushes).toHaveLength(1)
  })

  test('about someone who booked and left again says only that they left', async () => {
    const { id, driver, stranger } = await sharedTrip()

    await done(book(stranger.member, id))
    await done(leave(stranger.member, id))
    await runSender()

    expect(received(driver.phone).map(({ title }) => title)).toEqual([`${stranger.name} har afmeldt sig`])
  })

  test('about a change does not reach someone who has left in the meantime', async () => {
    const { id, driver, passenger } = await sharedTrip()

    await done(change(driver.member, id, { departure: '08:00' }))
    await done(leave(passenger.member, id))
    await runSender()

    expect(received(passenger.phone)).toEqual([])
    expect(received(driver.phone)).toHaveLength(1)
  })

  test('still gets through just after departure, because someone may be waiting', async () => {
    const [cancelledTrip, forgotten] = await Promise.all([sharedTrip(), sharedTrip()])
    pushes = []
    at('2027-01-04T07:29:50+01:00')
    await done(cancel(cancelledTrip.driver.member, cancelledTrip.id))

    at('2027-01-04T07:30:10+01:00')
    await runSender()
    expect(received(cancelledTrip.passenger.phone)).toHaveLength(1)

    at('2027-01-04T07:29:50+01:00')
    await done(cancel(forgotten.driver.member, forgotten.id))
    at('2027-01-04T08:10:00+01:00')
    await runSender()
    expect(received(forgotten.passenger.phone)).toEqual([])
  })

  test('goes before new-trip alerts when there are more than can be sent at once', async () => {
    const { id, driver, passenger } = await sharedTrip({ departure: '10:00' })
    const crowd = await memberWithPhone()
    for (let i = 0; i < 9; i++) await crowd.member.rpc('connect_phone', makePhone().connection)
    for (let i = 0; i < 3; i++) await postAs(madeUpName())
    await done(cancel(driver.member, id))

    await runSender()

    expect(received(passenger.phone)).toHaveLength(1)
  })

  test('waits while the app has gone back to the previous version, which can’t say what it is about', async () => {
    const { id, driver, passenger } = await sharedTrip()
    await done(cancel(driver.member, id))
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)

    const { data } = await visitor().rpc('claim_deliveries', { sender_key: settings.SENDER_KEY, most: 25 })
    expect(data).toMatchObject([{ kind: 'new_trip', endpoint: phone.connection.endpoint, driver_name: name }])

    await runSender()
    expect(received(passenger.phone)).toHaveLength(1)
  })
})

describe('sending', () => {
  test('happens once', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)

    await runSender()
    at('2027-01-04T07:00:00+01:00')
    await runSender()

    expect(told(phone, name)).toHaveLength(1)
  })

  test.each([
    ['answers with an error', () => new Response(null, { status: 503 })],
    ['does not answer', () => Promise.reject(new TypeError('no connection'))],
  ])('is tried again later when the service %s, and counts as failed until then', async (_, failure) => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)
    answer = (url) => (url === phone.connection.endpoint ? failure() : new Response(null, { status: 201 }))

    await expect(runSender()).rejects.toThrow('made-up.push.apple.com')
    await runSender()
    expect(told(phone, name)).toHaveLength(1)

    at('2027-01-04T06:01:00+01:00')
    await expect(runSender()).rejects.toThrow()
    at('2027-01-04T06:02:00+01:00')
    await runSender()
    expect(told(phone, name)).toHaveLength(2)

    answer = () => new Response(null, { status: 201 })
    at('2027-01-04T06:03:00+01:00')
    await runSender()
    expect(told(phone, name)).toHaveLength(3)
    expect(new Set(told(phone, name).map((notice) => notice.tag)).size).toBe(1)
  })

  test('reaches an iPhone, although Apple refuses every message with a topic', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)
    answer = () =>
      pushes.at(-1)!.headers.has('topic')
        ? Response.json({ reason: 'BadWebPushTopic' }, { status: 400 })
        : new Response(null, { status: 201 })

    await runSender()

    expect(told(phone, name)).toHaveLength(1)
  })

  test.each([
    ['the reason', { reason: 'BadWebPushTopic' }, '400 BadWebPushTopic from made-up.push.apple.com'],
    ['nothing else, because it could hold something private', { reason: 'phone of Made Up, 12 34 56 78' }, '400 from made-up.push.apple.com'],
  ])('that is refused leaves %s in the log', async (_, refusal, logged) => {
    await memberWithPhone()
    await postAs(madeUpName())
    answer = () => Response.json(refusal, { status: 400 })

    await expect(runSender()).rejects.toThrow(`1 of 1 notifications failed: ${logged}`)
  })

  test('stops for a phone that no longer takes notifications', async () => {
    const { phone } = await memberWithPhone()
    const [first, second] = [madeUpName(), madeUpName()]
    await postAs(first)
    answer = (url) => new Response(null, { status: url === phone.connection.endpoint ? 410 : 201 })
    await runSender()

    await postAs(second)
    at('2027-01-04T06:30:00+01:00')
    await runSender()

    expect(told(phone, first)).toHaveLength(1)
    expect(told(phone, second)).toEqual([])
  })

  test('one phone with impossible keys does not stop the others', async () => {
    const { phone } = await memberWithPhone()
    const member = await signedInMember()
    expect((await member.rpc('connect_phone', { ...makePhone().connection, p256dh: 'A'.repeat(87) })).error).toBeNull()
    const name = madeUpName()

    await postAs(name)
    await runSender()
    at('2027-01-04T06:30:00+01:00')
    await runSender()

    expect(told(phone, name)).toHaveLength(1)
    expect(pushes).toHaveLength(1)
  })

  test('uses the same proof for every phone at one service, because Apple refuses too many new ones', async () => {
    vi.resetModules()
    const { default: restarted } = await import('../../worker/index')
    await Promise.all([memberWithPhone(), memberWithPhone(), memberWithPhone()])

    await postAs(madeUpName())
    await restarted.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, settings)

    expect(pushes).toHaveLength(3)
    expect(new Set(pushes.map(({ headers }) => headers.get('authorization'))).size).toBe(1)
  })

  test('proves who we are, and lets the service drop the message when the trip departs', async () => {
    const { phone } = await memberWithPhone()
    await postAs(madeUpName())
    await runSender()

    const { headers } = pushes.find((push) => push.phone === phone.connection.endpoint)!
    expect(Number(headers.get('ttl'))).toBe(90 * 60)
    expect(headers.get('urgency')).toBe('high')
    expect(headers.get('content-encoding')).toBe('aes128gcm')
    const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(headers.get('authorization')!)!
    expect(key).toBe(sender.row.push_public_key)
    const [head, claims, signature] = token!.split('.')
    const point = Buffer.from(key!, 'base64url')
    const jwk = { kty: 'EC', crv: 'P-256', x: point.toString('base64url', 1, 33), y: point.toString('base64url', 33) }
    const verifier = createVerify('SHA256').update(`${head}.${claims}`)
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' })
    expect(verifier.verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, signature!, 'base64url')).toBe(true)
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toMatchObject({
      aud: 'https://made-up.push.apple.com',
      sub: 'https://github.com/SimIvers/svendborgturen',
    })
  })

  test('does nothing before the keys have been made', async () => {
    const { SENDER_KEY: _, ...withoutKey } = settings
    await expect(worker.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, withoutKey)).resolves.toBeUndefined()
  })

  test('is not for anyone else', async () => {
    const { member } = await memberWithPhone()
    for (const person of [visitor(), member]) {
      const claimed = await person.rpc('claim_notifications', { sender_key: 'a guess', most: 40 })
      const claimedBefore = await person.rpc('claim_deliveries', { sender_key: 'a guess', most: 40 })
      const reported = await person.rpc('report_deliveries', { sender_key: 'a guess', delivered: [], gone: [] })
      expect(claimed.error).toBeTruthy()
      expect(claimedBefore.error).toBeTruthy()
      expect(reported.error).toBeTruthy()
    }
    expect((await visitor().rpc('claim_notifications', { sender_key: null, most: 40 })).error?.message).toBe('sender_unknown')
  })
})

describe('a phone', () => {
  test('gets nothing after signing out', async () => {
    const { member, phone } = await memberWithPhone()
    const name = madeUpName()

    await member.auth.signOut({ scope: 'local' })
    await postAs(name)
    await runSender()

    expect(told(phone, name)).toEqual([])
  })

  test('can be connected again and again without getting anything twice', async () => {
    const { member, phone } = await memberWithPhone()
    const name = madeUpName()

    expect((await member.rpc('connect_phone', phone.connection)).error).toBeNull()
    await postAs(name)
    await runSender()

    expect(told(phone, name)).toHaveLength(1)
  })

  test('follows the member who used it last', async () => {
    const { phone } = await memberWithPhone()
    const next = await signedInMember()
    await next.rpc('connect_phone', phone.connection)
    await setAlerts(next, false)
    const name = madeUpName()

    await postAs(name)
    await runSender()

    expect(told(phone, name)).toEqual([])
  })

  describe('that messages do not reach', () => {
    const isFailing = async (member: Person) => (await member.from('my_notifications').select().single()).data!.phone_is_failing
    const refuse = (phone: Phone) => {
      answer = (url) => new Response(null, { status: url === phone.connection.endpoint ? 400 : 201 })
    }

    test('is told so after five minutes, until a message gets through', async () => {
      const { member, phone } = await memberWithPhone()
      const other = await memberWithPhone()
      refuse(phone)
      await postAs(madeUpName())

      await runAt(0, 1, 3)
      expect(await isFailing(member)).toBe(false)
      await runAt(7)
      expect(await isFailing(member)).toBe(true)
      expect(await isFailing(other.member)).toBe(false)
      // Opening the app connects the phone again, which doesn't make messages arrive.
      await member.rpc('connect_phone', phone.connection)
      expect(await isFailing(member)).toBe(true)

      answer = () => new Response(null, { status: 201 })
      await runAt(15)
      expect(await isFailing(member)).toBe(false)
    })

    test('does not count as notifications for the others on a trip', async () => {
      const { member, phone } = await memberWithPhone()
      const name = madeUpName()
      const driver = await postAs(name)
      expect((await book(member, (await find(member, name)).data![0].id)).error).toBeNull()
      const reachable = async () => (await drives(driver)).data![0].passengers[0].gets_notifications
      expect(await reachable()).toBe(true)

      refuse(phone)
      await postAs(madeUpName())
      await runAt(0, 1, 3, 7)

      expect(await reachable()).toBe(false)
    })

    test('can still be reported by the previous version of the program', async () => {
      const report = { sender_key: settings.SENDER_KEY, delivered: [], gone: [] }
      expect((await visitor().rpc('report_deliveries', report)).error).toBeNull()
    })
  })

  test('is forgotten when the member has connected ten newer ones', async () => {
    const { member, phone } = await memberWithPhone()
    at('2027-01-04T06:01:00+01:00')
    const newer = Array.from({ length: 10 }, makePhone)
    for (const { connection } of newer) await member.rpc('connect_phone', connection)
    const name = madeUpName()

    await postAs(name)
    await runSender()

    expect(told(phone, name)).toEqual([])
    for (const each of newer) expect(told(each, name)).toHaveLength(1)
  })

  test.each([
    { endpoint: 'http://made-up.push.apple.com/1' },
    { endpoint: 'https://someone@made-up.push.apple.com/1' },
    { endpoint: 'https://made-up.push.apple.com:8080/1' },
    { endpoint: `https://made-up.push.apple.com/${'1'.repeat(2000)}` },
    // Our program calls the address, so it must belong to a service that phones really use.
    { endpoint: 'https://example.com/1' },
    { endpoint: 'https://push.apple.com.example.com/1' },
    { endpoint: 'https://example.com/.push.apple.com/1' },
    { endpoint: 'https://notpush.apple.com/1' },
    { endpoint: null },
    { p256dh: 'short' },
    { auth: 'short' },
  ])('is refused with %o', async (wrong) => {
    const member = await signedInMember()
    const { error } = await member.rpc('connect_phone', { ...makePhone().connection, ...wrong })
    expect(error?.message).toBe('phone_keys_invalid')
  })

  test.each([
    'fcm.googleapis.com',
    // Some versions of Chrome.
    'jmt17.google.com',
    'web.push.apple.com',
    'updates.push.services.mozilla.com',
    'wns2-par02p.notify.windows.com',
  ])('can use the service at %s', async (service) => {
    const member = await signedInMember()
    const connection = { ...makePhone().connection, endpoint: `https://${service}/made-up/${randomUUID()}` }
    expect((await member.rpc('connect_phone', connection)).error).toBeNull()
  })
})

describe('the choices', () => {
  test('alerts are on until the member turns them off, and the key for phones is there', async () => {
    const member = await signedInMember()
    const mine = () => member.from('my_notifications').select()
    const push_public_key = sender.row.push_public_key

    expect((await mine()).data).toEqual([{ new_trip_alerts: true, push_public_key, phone_is_failing: false }])
    await setAlerts(member, false)
    expect((await mine()).data).toEqual([{ new_trip_alerts: false, push_public_key, phone_is_failing: false }])
  })

  test('are only for members', async () => {
    const unfinished = await signedInWithoutDetails()
    expect((await unfinished.from('my_notifications').select()).data).toEqual([])
    expect((await setAlerts(unfinished, true)).error?.message).toBe('not_a_member')
    expect((await unfinished.rpc('connect_phone', makePhone().connection)).error?.message).toBe('not_a_member')
    expect((await visitor().from('my_notifications').select()).error?.code).toBe('42501')
    expect((await setAlerts(visitor() as Person, true)).error?.code).toBe('42501')
  })
})

test('nobody can open the tables behind notifications', async () => {
  const { member } = await memberWithPhone()
  for (const table of ['phones', 'messages', 'deliveries', 'sender']) {
    for (const person of [visitor(), member]) {
      expect((await person.from(table).select()).error?.code).toBe('42501')
      expect((await person.from(table).delete().not('ctid', 'is', null)).error?.code).toBe('42501')
    }
  }
})

describe('the owner', () => {
  beforeEach(async () => {
    // What people did in other tests looks like misuse, and would be warned about here.
    // Also on trips that have lost their driver, because the driver deleted their account.
    for (const [table, column] of [['trips', 'id'], ['recent_drivers', 'driver_id']] as const) {
      const { error } = await owner.from(table).delete().not(column, 'is', null)
      if (error) throw error
    }
  })

  test('gets a report when the program crashes, without what the database said about anyone', async () => {
    databaseAnswer = () => new Response('Asta Prøvesen, Møllergade 12, 12 34 56 78')

    await expect(runSender()).rejects.toThrow('Asta')

    expect(problems()).toMatchObject([
      {
        environment: 'test',
        release: 'made-up-release',
        level: 'error',
        sdk: { settings: { infer_ip: 'never' } },
        exception: { values: [{ type: 'SyntaxError', stacktrace: { frames: expect.any(Array) } }] },
      },
    ])
    expect(reports[0]!.url).toContain('https://reports.example.com/api/42/envelope/?sentry_key=made-up-key')
    expect(JSON.stringify(reports)).not.toMatch(/Asta|Prøvesen|Møllergade|12 34/)
  })
  test('gets a report of a crash only twice an hour, however often it happens', async () => {
    databaseAnswer = () => new Response(null, { status: 500 })

    await runAt(0, 1, 2, 29, 30, 31)

    expect(problems()).toHaveLength(2)
  })

  test('is warned when a notification has failed for a quarter of an hour, and not before', async () => {
    await refusingPhone()

    await runAt(0)
    expect(problems()).toEqual([])

    await runAt(1, 3, 7, 15, 30)
    expect(problems()).toMatchObject([
      {
        environment: 'test',
        fingerprint: ['notifications_failing', ''],
        exception: { values: [{ type: 'Notifications are not reaching members' }] },
      },
    ])
    expect(JSON.stringify(reports)).not.toContain('made-up.push.apple.com')
  })

  test('hears no more about it when the notifications get through again', async () => {
    await refusingPhone()
    await runAt(0, 1, 3, 7, 15)
    answer = () => new Response(null, { status: 201 })

    await runAt(31)
    at('2027-01-04T07:00:00+01:00')
    await runSender()

    expect(problems()).toEqual([])
  })

  test('is warned when a regular job has not run on time', async () => {
    await runDaytimeJob()
    at('2027-01-04T18:30:00+01:00')
    await runSender()
    expect(problems()).toEqual([])

    at('2027-01-04T19:30:00+01:00')
    await runSender()
    expect(problems()).toMatchObject([
      {
        fingerprint: ['job_late', 'use_the_database'],
        exception: { values: [{ type: 'A regular job has not run on time', value: 'use_the_database' }] },
      },
    ])
  })

  test('is told once a day about someone who cancels a lot or books with many drivers, without who it is', async () => {
    // Later than everything the other tests have done.
    at('2027-02-10T06:00:00+01:00')
    await owner.from('jobs').update({ finished_at: time }).not('name', 'is', null)
    const member = await signedInMember()
    for (let i = 0; i < 10; i++) {
      const name = madeUpName()
      await post(await signedInMember(name), { day: '2027-02-20' })
      const { id } = (await find(member, name)).data![0]
      expect((await book(member, id)).error).toBeNull()
      expect((await leave(member, id)).error).toBeNull()
    }
    const mentioned = () => problems().map(({ fingerprint }) => fingerprint).sort()

    await runSender()
    expect(mentioned()).toEqual([
      ['many_cancellations', '2027-02-10'],
      ['many_drivers', '2027-02-10'],
    ])
    expect(JSON.stringify(reports)).not.toMatch(/Prøvesen|12 34 56 78/)

    // The owner can press Resolve without hearing about the same thing again.
    reports = []
    at('2027-02-10T08:30:00+01:00')
    await runSender()
    expect(mentioned()).toEqual([])
  }, 20_000)

  test('is warned by Sentry when the program stops, because it gives a sign of life twice an hour', async () => {
    await runAt(0, 1, 29)
    databaseAnswer = () => new Response(null, { status: 500 })
    await runAt(30)

    const signs = reports.filter(({ url }) => url.includes('/cron/'))
    expect(signs).toHaveLength(2)
    expect(signs[0]!.url).toBe('https://reports.example.com/api/42/cron/program-at-cloudflare/made-up-key/')
    expect(JSON.parse(signs[0]!.body)).toMatchObject({
      status: 'ok',
      environment: 'test',
      monitor_config: { schedule: { type: 'interval', value: 30, unit: 'minute' } },
    })
  })

  test('can wait with setting up Sentry, and a Sentry that is down harms nothing', async () => {
    const { phone } = await memberWithPhone()
    const name = madeUpName()
    await postAs(name)

    await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, { ...settings, SENTRY_DSN: undefined })
    expect(told(phone, name)).toHaveLength(1)
    expect(reports).toEqual([])

    await worker.scheduled(
      { cron: '* * * * *', scheduledTime: Date.parse(time) },
      { ...settings, SENTRY_DSN: 'this is not an address' },
    )
  })

  test('is the only one who can ask what has stopped working', async () => {
    for (const person of [visitor(), await signedInMember()]) {
      expect((await person.rpc('problems_to_report', { sender_key: 'guess' })).error?.message).toMatch(
        /sender_unknown|permission denied/,
      )
      expect((await person.rpc('job_finished', { sender_key: 'guess', job: 'use_the_database' })).error?.message).toMatch(
        /sender_unknown|permission denied/,
      )
      expect((await person.from('jobs').select()).error?.code).toBe('42501')
    }
  })
})
