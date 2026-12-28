import type { Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import type { Connection } from '../../supabase/local/connection'
import { emailedCode } from '../emails'
import { address, connect, createMember, madeUpName } from '../made-up-people'
import { makePhone } from '../push'

export const database = (): Connection => JSON.parse(process.env.TEST_DATABASE!)

export const codeFor = (email: string, count = 1) => emailedCode(database(), email, count)

/**
 * Sets the time for the app and for the rules in the database.
 * Choose a time that has passed. After a future one, the app would think that the sign-in had run out.
 */
export async function setClock(page: Page, time: string) {
  await page.clock.setFixedTime(time)
  await page.route('**/rest/v1/**', (route) =>
    route.fallback({ headers: { ...route.request().headers(), 'x-test-clock': time } }),
  )
}

/** Less than 24 hours after 6 o'clock on 2 March, so phone numbers and house numbers show. */
export const nextMorning = { day: '2026-03-03', departure: '05:30' }

interface Trip {
  day: string
  departure: string
  direction?: 'to_nyborg' | 'from_nyborg'
  seats?: number
}

/** Someone who is signed in, but doesn't use the app. */
async function signedInAt(time: string, login: { email: string; password: string }) {
  const member = connect(database(), database().publicKey, { global: { headers: { 'x-test-clock': time } } })
  const signedIn = await member.auth.signInWithPassword(login)
  if (signedIn.error) throw signedIn.error
  return member
}

/** A new made-up member who doesn't use the app. */
async function memberAt(time: string, name?: string) {
  const login = await createMember(database(), name)
  return { member: await signedInAt(time, login), login }
}

/** Someone who was a member until the owner removed them. */
export async function removedMember() {
  const name = madeUpName()
  const login = await createMember(database(), name)
  const owner = connect(database(), database().secretKey)
  const found = await owner.rpc('preview_removal', { search: name })
  if (found.error) throw found.error
  const { error } = await owner.rpc('remove_member', { member_id: found.data[0].member_id, name })
  if (error) throw error
  return login
}

/** A new made-up member posts these trips, without using the app. Returns their login. */
export async function postTrips(name: string, time: string, trips: Trip[]) {
  const { member: driver, login } = await memberAt(time, name)
  for (const trip of trips) {
    const { error } = await driver.rpc('post_trip', { direction: 'to_nyborg', ...address, seats: 3, ...trip })
    if (error) throw error
  }
  return login
}

interface Passenger {
  hasPhone?: boolean
  /** Someone who is a member already, instead of a new one. */
  login?: Awaited<ReturnType<typeof createMember>>
}

/** A made-up member books the first trip by this driver, without using the app. Returns their login. */
export async function bookTrip(driverName: string, time: string, name?: string, { hasPhone, login: known }: Passenger = {}) {
  const { member, login } = known ? { member: await signedInAt(time, known), login: known } : await memberAt(time, name)
  if (hasPhone) {
    const connected = await member.rpc('connect_phone', makePhone().connection)
    if (connected.error) throw connected.error
  }
  const found = await member.from('upcoming_trips').select().eq('driver_name', driverName).order('departs_at').limit(1)
  if (found.error) throw found.error
  const { error } = await member.rpc('book_seat', { trip_id: found.data[0].id, will_contact_driver: true })
  if (error) throw error
  return login
}

/** The driver cancels their first trip, without using the app. */
export async function cancelTrip(login: { email: string; password: string }, time: string, message?: string) {
  const driver = await signedInAt(time, login)
  const found = await driver.from('trips_i_drive').select().order('departs_at').limit(1)
  if (found.error) throw found.error
  const { error } = await driver.rpc('cancel_trip', { trip_id: found.data[0].id, message })
  if (error) throw error
}

/** The driver moves their first trip to another time, without using the app. */
export async function moveTrip(login: { email: string; password: string }, time: string, departure: string) {
  const driver = await signedInAt(time, login)
  const { data, error } = await driver.from('trips_i_drive').select().order('departs_at').limit(1)
  if (error) throw error
  const { id, departs_at, street, house_number, town, seats } = data[0]
  const day = departs_at.slice(0, 10)
  const changed = await driver.rpc('change_trip', { trip_id: id, day, departure, street, house_number, town, seats })
  if (changed.error) throw changed.error
}

/** Signs in a new made-up member through the sign-in screen. */
export async function signInNewMember(page: Page, name?: string) {
  const login = await createMember(database(), name)
  await page.goto('/log-ind')
  await signIn(page, login)
  await page.getByRole('heading', { level: 1, name: 'Find ture' }).waitFor()
  return login
}

export async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Adgangskode').fill(password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

/**
 * Stands in for the list of leaked passwords. Returns everything the app sent to it,
 * so a test can check that the password wasn't there.
 */
export async function leakedPasswords(page: Page, leaked: string[] = []) {
  const sent: string[] = []
  const hashes = leaked.map((password) => createHash('sha1').update(password).digest('hex').toUpperCase())
  await page.route('https://api.pwnedpasswords.com/**', async (route) => {
    const request = route.request()
    sent.push([request.url(), JSON.stringify(request.headers()), request.postData()].join('\n'))
    const start = request.url().slice(-5)
    const lines = hashes.filter((hash) => hash.startsWith(start)).map((hash) => `${hash.slice(5)}:42`)
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      body: ['0018A45C4D1DEF81644B54AB7F969B88D65:3', ...lines].join('\r\n'),
    })
  })
  return sent
}

const house = (street: string, number: string, town: string) => ({
  type: 'husnummer',
  titel: `${street} ${number}, ${town}`,
  vejnavn: street,
  husnummer: number,
})
const street = (name: string, postcode: string, town: string) => ({
  type: 'navngivenvejpostnummer',
  titel: `${name} ${postcode} ${town}`,
  vejnavn: name,
  postnr: postcode,
  postdistrikt: town,
})

/** What the real search answered on 27 December 2026, shortened. */
const answers: Record<string, object[]> = {
  Mølle: [{ type: 'vejnavn', titel: 'Møllergade', vejNavn: 'Møllergade' }],
  Møllergade: [street('Møllergade', '5960', 'Marstal'), street('Møllergade', '5700', 'Svendborg')],
  'Møllergade 12, 5700 Svendborg': [house('Møllergade', '12', '5700 Svendborg')],
  'Bergmannsvej 4': [
    house('Bergmannsvej', '4A', 'Thurø, 5700 Svendborg'),
    house('Bergmannsvej', '4B', 'Thurø, 5700 Svendborg'),
  ],
}

/** Stands in for the address search. Returns every search the app made. */
export async function addressSearch(page: Page) {
  const searches: URLSearchParams[] = []
  await page.route('https://adressevaelger.dk/**', async (route) => {
    const search = new URL(route.request().url()).searchParams
    searches.push(search)
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 'ok', beskrivelse: '', fund: answers[search.get('tekst')!.trim()] ?? [] },
    })
  })
  return searches
}

/**
 * Stands in for the phone's own question about notifications and for its notification service, which the browser in
 * these tests doesn't have. Call it before the app is opened. Returns the phone's address and keys.
 */
export async function phoneThatAnswers(page: Page, answer: NotificationPermission, connection = makePhone().connection) {
  await page.addInitScript(
    ({ answer, connection }) => {
      // Playwright's version of Safari's engine has none of this. A real iPhone does, in an app on the home screen.
      if (!('PushManager' in window)) {
        class MadeUpPushManager {}
        const manager = new MadeUpPushManager()
        Object.assign(window, { PushManager: MadeUpPushManager, Notification: class {} })
        // The background program is blocked there, see playwright.config.ts.
        const registration = { pushManager: manager }
        Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve(registration) })
        Object.defineProperty(navigator.serviceWorker, 'getRegistration', { value: async () => registration })
      }
      const saved = () => (localStorage.getItem('made-up-permission') ?? 'default') as NotificationPermission
      Object.defineProperty(Notification, 'permission', { get: saved })
      Notification.requestPermission = async () => {
        localStorage.setItem('made-up-permission', answer)
        return answer
      }
      let key: BufferSource | null = null
      const subscription = {
        get options() {
          return { applicationServerKey: key }
        },
        toJSON: () => ({ endpoint: connection.endpoint, keys: { p256dh: connection.p256dh, auth: connection.auth } }),
        unsubscribe: async () => {
          localStorage.removeItem('made-up-connection')
          return true
        },
      }
      const decode = (text: string) =>
        Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0)).buffer
      PushManager.prototype.getSubscription = async () => {
        const kept = localStorage.getItem('made-up-connection')
        if (!kept) return null
        key = decode(kept)
        return subscription as unknown as PushSubscription
      }
      PushManager.prototype.subscribe = async (options) => {
        localStorage.setItem('made-up-connection', options!.applicationServerKey as string)
        key = decode(options!.applicationServerKey as string)
        return subscription as unknown as PushSubscription
      }
    },
    { answer, connection },
  )
  return connection
}

/** Whether this phone is connected to a member. The app itself can't ask. */
export async function isConnected({ endpoint }: { endpoint: string }) {
  const { data, error } = await connect(database(), database().secretKey).from('phones').select().eq('endpoint', endpoint)
  if (error) throw error
  return data.length === 1
}

/** As if the phone's own notification service has refused every message for a long time. */
export async function messagesFail({ endpoint }: { endpoint: string }) {
  const owner = connect(database(), database().secretKey)
  const { error } = await owner.from('phones').update({ failing_since: '2020-01-01T00:00:00Z' }).eq('endpoint', endpoint)
  if (error) throw error
}

/** The id of the first trip by this driver, which is part of the address that a notification opens. */
export async function tripBy(driverName: string): Promise<string> {
  const owner = connect(database(), database().secretKey)
  const { data, error } = await owner.from('trips').select('id, members!inner(name)').eq('members.name', driverName)
  if (error) throw error
  return data[0]!.id
}
