import { encryptNotification, vapidHeaders } from '@block65/webcrypto-web-push'
import { text } from '../src/text'
import { dayName, dayOf, timeOf } from '../src/time'
import type { Direction } from '../src/trips'
import { callDatabase, type Settings } from './database'

/** One message for one phone, from claim_notifications in the database. */
interface Delivery {
  message_id: number
  phone_id: string
  endpoint: string
  p256dh: string
  auth: string
  kind: 'new_trip' | 'booked' | 'left' | 'changed' | 'cancelled'
  trip_id: string
  direction: Direction
  departs_at: string
  arrives_at: string
  street: string
  /** Only for a passenger whose trip has changed, and empty until 24 hours before departure. */
  house_number: string | null
  town: string
  /** Empty if they have deleted their account. */
  driver_name: string
  /** Who booked or left. Empty if they have deleted their account. */
  passenger_name: string | null
  /** What someone wrote when they left or cancelled. */
  written: string | null
  /** Whether the new time overlaps another trip that the passenger is on. */
  overlaps: boolean
  seats_left: number
  /** For as long as the message is useful. */
  seconds_left: number
}

/**
 * How many to send in one run, which is once a minute. Cloudflare's free plan allows 50 requests and 10 milliseconds
 * of calculation in a run. Locking one message takes about 0.2 milliseconds. The rest wait for the next minute.
 */
const most = 25

/** The longest that Google's service keeps a message for a phone that is turned off: four weeks. */
const longestWait = 28 * 24 * 60 * 60

/** Some notifications did not get through. They will be tried again. */
export class NotDelivered extends Error {}

/**
 * Sends the messages that are waiting. The database keeps each one until we report that it was sent, and hands it
 * out again later if we don't. So a message can arrive twice, but it can't get lost.
 */
export async function sendNotifications(settings: Settings) {
  const { SENDER_KEY: sender_key } = settings
  // The first release makes the keys, see scripts/release.sh.
  if (!sender_key) return console.log('Notifications have not been set up')

  const deliveries: Delivery[] = await callDatabase(settings, 'claim_notifications', { sender_key, most })
  if (!deliveries.length) return

  const results = await Promise.all(deliveries.map(async (delivery) => ({ delivery, result: await send(delivery, settings) })))
  const failures = results.filter(({ result }) => result !== 'sent' && result !== 'gone')
  await callDatabase(settings, 'report_deliveries', {
    sender_key,
    delivered: results
      .filter(({ result }) => result === 'sent')
      .map(({ delivery: { message_id, phone_id } }) => ({ message_id, phone_id })),
    gone: results.filter(({ result }) => result === 'gone').map(({ delivery }) => delivery.phone_id),
    // The app tells their members.
    failed: failures.map(({ delivery }) => delivery.phone_id),
  })

  // Shows up as a failed run at Cloudflare. Never add names or whole addresses: they don't belong in a log.
  if (failures.length) {
    const reasons = new Set(failures.map(({ result }) => result))
    throw new NotDelivered(`${failures.length} of ${results.length} notifications failed: ${[...reasons].join(', ')}`)
  }
}

/** Returns 'sent', 'gone' when the phone can't be reached any more, or what went wrong. */
async function send(delivery: Delivery, settings: Settings): Promise<string> {
  const { endpoint, p256dh, auth, seconds_left } = delivery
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
        // Never add a topic: Apple refuses the message with 400 BadWebPushTopic, although the standard allows one.
        // A message that is sent twice still shows only once, because of the tag in notice().
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
      },
      body: body as BodyInit,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (answer.ok || answer.status === 404 || answer.status === 410) {
      await answer.body?.cancel()
      return answer.ok ? 'sent' : 'gone'
    }
    return `${[answer.status, await reasonIn(answer)].filter(Boolean).join(' ')} from ${service.host}`
  } catch {
    return `no answer from ${service.host}`
  }
}

/** Apple says why it refuses a message in one word. Anything else is left out, because it ends up in a log. */
async function reasonIn(answer: Response) {
  // Only the first piece is read. A member chooses the address, so the answer could be endless.
  const reader = answer.body?.getReader()
  const { value } = (await reader?.read()) ?? {}
  await reader?.cancel()
  return /"reason"\s*:\s*"([A-Za-z]{1,40})"/.exec(new TextDecoder().decode(value))?.[1]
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
function notice(delivery: Delivery) {
  const { title, lines } = wording(delivery)
  return {
    title,
    body: lines.filter(Boolean).join('\n'),
    /** Where a tap leads. */
    open: delivery.kind === 'new_trip' ? `/find-ture?tur=${delivery.trip_id}` : '/mine-ture',
    /** A second notification with the same tag replaces the first. */
    tag: `message-${delivery.message_id}`,
  }
}

/** Phones may show only the first lines, so what matters most comes first. Empty lines are left out. */
function wording(trip: Delivery): { title: string; lines: (string | false | null)[] } {
  const { newTripAlert, ownTrip } = text
  const [day, departure, arrival] = [dayName(dayOf(trip.departs_at)), timeOf(trip.departs_at), timeOf(trip.arrives_at)]
  const seats = text.trip.seats(trip.seats_left)
  const written = trip.written && ownTrip.written(trip.written)
  switch (trip.kind) {
    case 'new_trip':
      return {
        title: newTripAlert.title[trip.direction],
        lines: [
          newTripAlert.when(day, departure, arrival),
          `${trip.street}, ${trip.town}`,
          newTripAlert.who(trip.driver_name, seats),
        ],
      }
    case 'booked':
    case 'left':
      return {
        title: ownTrip[trip.kind](trip.passenger_name || ownTrip.someone),
        lines: [ownTrip.name[trip.direction], ownTrip.when(day, departure), written, seats],
      }
    case 'changed':
      return {
        title: ownTrip.changed(ownTrip.name[trip.direction]),
        lines: [
          newTripAlert.when(day, departure, arrival),
          trip.overlaps && ownTrip.overlaps,
          `${[trip.street, trip.house_number].filter(Boolean).join(' ')}, ${trip.town}`,
          ownTrip.driver(trip.driver_name),
        ],
      }
    case 'cancelled':
      return {
        title: ownTrip.cancelled(ownTrip.name[trip.direction]),
        lines: [ownTrip.when(day, departure), written, trip.driver_name && ownTrip.driver(trip.driver_name)],
      }
  }
}
