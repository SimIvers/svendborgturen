import { encryptNotification, vapidHeaders } from '@block65/webcrypto-web-push'
import { text } from '../src/text'
import { dayName, dayOf, timeOf } from '../src/time'
import type { Direction } from '../src/trips'
import { callDatabase, type Settings } from './database'

/** One message for one phone, from claim_deliveries in the database. */
interface Delivery {
  message_id: number
  phone_id: string
  endpoint: string
  p256dh: string
  auth: string
  kind: 'new_trip'
  trip_id: string
  direction: Direction
  departs_at: string
  arrives_at: string
  street: string
  town: string
  driver_name: string
  seats_left: number
  /** Until the trip departs. */
  seconds_left: number
}

/**
 * How many to send in one run, which is once a minute. Cloudflare's free plan allows 50 requests and 10 milliseconds
 * of calculation in a run. Locking one message takes about 0.2 milliseconds. The rest wait for the next minute.
 */
const most = 25

/** The longest that Google's service keeps a message for a phone that is turned off: four weeks. */
const longestWait = 28 * 24 * 60 * 60

/**
 * Sends the messages that are waiting. The database keeps each one until we report that it was sent, and hands it
 * out again later if we don't. So a message can arrive twice, but it can't get lost.
 */
export async function sendNotifications(settings: Settings) {
  const { SENDER_KEY: sender_key } = settings
  // The first release makes the keys, see scripts/release.sh.
  if (!sender_key) return console.log('Notifications have not been set up')

  const deliveries: Delivery[] = await callDatabase(settings, 'claim_deliveries', { sender_key, most })
  if (!deliveries.length) return

  const results = await Promise.all(deliveries.map(async (delivery) => ({ delivery, result: await send(delivery, settings) })))
  await callDatabase(settings, 'report_deliveries', {
    sender_key,
    delivered: results
      .filter(({ result }) => result === 'sent')
      .map(({ delivery: { message_id, phone_id } }) => ({ message_id, phone_id })),
    gone: results.filter(({ result }) => result === 'gone').map(({ delivery }) => delivery.phone_id),
  })

  // Shows up as a failed run at Cloudflare. Never add names or whole addresses: they don't belong in a log.
  const failures = results.map(({ result }) => result).filter((result) => result !== 'sent' && result !== 'gone')
  if (failures.length) {
    throw new Error(`${failures.length} of ${results.length} notifications failed: ${[...new Set(failures)].join(', ')}`)
  }
}

/** Returns 'sent', 'gone' when the phone can't be reached any more, or what went wrong. */
async function send(delivery: Delivery, settings: Settings): Promise<string> {
  const { endpoint, p256dh, auth, message_id, seconds_left } = delivery
  const phone = { endpoint, expirationTime: null, keys: { p256dh, auth } }

  let body: Uint8Array
  let service: URL
  try {
    service = new URL(endpoint)
    body = await encryptNotification(phone, new TextEncoder().encode(JSON.stringify(notice(delivery))), { pad: false })
  } catch {
    // The address or the keys are not real, so no message can ever reach it.
    return 'gone'
  }

  try {
    const answer = await fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: await proofOfSender(phone, settings),
        ttl: String(Math.min(seconds_left, longestWait)),
        urgency: 'high',
        // If a message is sent twice before the phone is turned on, only the newest is kept.
        topic: `message-${message_id}`,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
      },
      body: body as BodyInit,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    await answer.body?.cancel()
    if (answer.ok) return 'sent'
    return answer.status === 404 || answer.status === 410 ? 'gone' : `${answer.status} from ${service.host}`
  } catch {
    return `no answer from ${service.host}`
  }
}

/** Kept between runs for as long as Cloudflare keeps this program open. Apple asks for at most one new proof an hour. */
const proofs = new Map<string, { value: Promise<string>; madeAt: number }>()

/** Proves to the phone's notification service that the message comes from us. It is the same for all its phones. */
function proofOfSender(phone: Parameters<typeof vapidHeaders>[0], settings: Settings) {
  const name = `${new URL(phone.endpoint).origin} ${settings.PUSH_PUBLIC_KEY}`
  const known = proofs.get(name)
  if (known && Date.now() - known.madeAt < 60 * 60_000) return known.value
  // Saved before it is ready, because many messages to the same service are sent at once.
  const value = vapidHeaders(phone, {
    subject: 'https://github.com/SimIvers/svendborgturen',
    publicKey: settings.PUSH_PUBLIC_KEY!,
    privateKey: settings.PUSH_PRIVATE_KEY!,
  }).then(({ headers }) => headers.authorization)
  value.catch(() => proofs.delete(name))
  proofs.set(name, { value, madeAt: Date.now() })
  return value
}

/** What public/service-worker.js shows on the phone. */
function notice(trip: Delivery) {
  return {
    title: text.newTripAlert.title[trip.direction],
    body: [
      text.newTripAlert.when(dayName(dayOf(trip.departs_at)), timeOf(trip.departs_at), timeOf(trip.arrives_at)),
      `${trip.street}, ${trip.town}`,
      text.newTripAlert.who(trip.driver_name, text.trip.seats(trip.seats_left)),
    ].join('\n'),
    /** Where a tap leads. */
    open: `/find-ture?tur=${trip.trip_id}`,
    /** A second notification with the same tag replaces the first. */
    tag: `message-${trip.message_id}`,
  }
}
