import { createVerify, createPublicKey } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, inject, test, vi } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import worker from '../../worker/index'
import { connect, madeUpName } from '../made-up-people'
import { makePhone, type Notice, type Phone } from '../push'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'
import { cancel, drives, find, post, type Person } from './trips'

const database = inject('database')
// New ones in every run, made in the same way as in a release.
const sender = await makeSenderKeys()
const settings = { SUPABASE_URL: database.url, SUPABASE_PUBLISHABLE_KEY: database.publicKey, ...sender.secrets }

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
  pushes = []
  answer = () => new Response(null, { status: 201 })
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.startsWith(database.url)) {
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
const runSender = () => worker.scheduled({ cron: '* * * * *' }, settings)

async function memberWithPhone() {
  const member = await signedInMember()
  const phone = makePhone()
  const { error } = await member.rpc('connect_phone', phone.connection)
  if (error) throw error
  return { member, phone }
}

/** What a phone was told about trips by this driver. */
const told = (phone: Phone, driver: string): Notice[] =>
  pushes
    .filter((push) => push.phone === phone.connection.endpoint)
    .map((push) => phone.read(push.body))
    .filter((notice) => notice.body.includes(driver))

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

    await expect(runSender()).rejects.toThrow('push.example.com')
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

  test.each([
    ['keys', { p256dh: 'A'.repeat(87) }],
    ['address', { endpoint: 'https://999.999.999.999/' }],
  ])('one phone with an impossible %s does not stop the others', async (_, broken) => {
    const { phone } = await memberWithPhone()
    const member = await signedInMember()
    expect((await member.rpc('connect_phone', { ...makePhone().connection, ...broken })).error).toBeNull()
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
    await restarted.scheduled({ cron: '* * * * *' }, settings)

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
      aud: 'https://push.example.com',
      sub: 'https://github.com/SimIvers/svendborgturen',
    })
  })

  test('does nothing before the keys have been made', async () => {
    const { SENDER_KEY: _, ...withoutKey } = settings
    await expect(worker.scheduled({ cron: '* * * * *' }, withoutKey)).resolves.toBeUndefined()
  })

  test('is not for anyone else', async () => {
    const { member } = await memberWithPhone()
    for (const person of [visitor(), member]) {
      const claimed = await person.rpc('claim_deliveries', { sender_key: 'a guess', most: 40 })
      const reported = await person.rpc('report_deliveries', { sender_key: 'a guess', delivered: [], gone: [] })
      expect(claimed.error).toBeTruthy()
      expect(reported.error).toBeTruthy()
    }
    expect((await visitor().rpc('claim_deliveries', { sender_key: null, most: 40 })).error?.message).toBe('sender_unknown')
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
    { endpoint: 'http://push.example.com/1' },
    { endpoint: 'https://someone@push.example.com/1' },
    { endpoint: 'https://push.example.com:8080/1' },
    { endpoint: `https://push.example.com/${'1'.repeat(2000)}` },
    { endpoint: null },
    { p256dh: 'short' },
    { auth: 'short' },
  ])('is refused with %o', async (wrong) => {
    const member = await signedInMember()
    const { error } = await member.rpc('connect_phone', { ...makePhone().connection, ...wrong })
    expect(error?.message).toBe('phone_keys_invalid')
  })
})

describe('the choices', () => {
  test('alerts are on until the member turns them off, and the key for phones is there', async () => {
    const member = await signedInMember()
    const mine = () => member.from('my_notifications').select()
    const push_public_key = sender.row.push_public_key

    expect((await mine()).data).toEqual([{ new_trip_alerts: true, push_public_key }])
    await setAlerts(member, false)
    expect((await mine()).data).toEqual([{ new_trip_alerts: false, push_public_key }])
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
