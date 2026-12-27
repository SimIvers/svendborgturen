import worker from '../../worker/index'
import { connect } from '../made-up-people'
import type { Notice, Phone } from '../push'
import { database } from './people'

/**
 * Stands in for the every-minute run at Cloudflare: runs the real program at this time, and returns what these phones
 * were sent. It sends a limited number of messages in each run, and those of other tests may be first in line, so it
 * runs until there are no more. No request ever leaves this computer.
 */
export async function runProgram(time: string, phones: Phone[]): Promise<Notice[][]> {
  const { url, publicKey, secretKey } = database()
  const received = phones.map((): Notice[] => [])
  // Other tests use the same database at the same time. Their phones are left as they are.
  const found = await connect(database(), secretKey)
    .from('phones')
    .select('id')
    .in('endpoint', phones.map(({ connection }) => connection.endpoint))
  if (found.error) throw found.error
  const ours = new Set(found.data.map(({ id }) => id))

  let sent = 0
  const realFetch = globalThis.fetch
  globalThis.fetch = async (input, init = {}) => {
    const address = String(input)
    if (!address.startsWith(url)) {
      sent++
      const index = phones.findIndex(({ connection }) => connection.endpoint === address)
      if (index >= 0) received[index]!.push(phones[index]!.read(Buffer.from(init.body as Uint8Array)))
      return new Response(null, { status: 201 })
    }
    if (address.endsWith('/report_deliveries')) {
      const report = JSON.parse(String(init.body))
      report.delivered = report.delivered.filter(({ phone_id }: { phone_id: string }) => ours.has(phone_id))
      report.gone = report.gone.filter((id: string) => ours.has(id))
      init = { ...init, body: JSON.stringify(report) }
    }
    return realFetch(input, { ...init, headers: { ...init.headers, 'x-test-clock': time } })
  }
  try {
    const settings = {
      SUPABASE_URL: url,
      SUPABASE_PUBLISHABLE_KEY: publicKey,
      VERSION: 'live',
      ...JSON.parse(process.env.TEST_SENDER_KEYS!),
    }
    do {
      sent = 0
      await worker.scheduled({ cron: '* * * * *', scheduledTime: Date.parse(time) }, settings)
    } while (sent)
  } finally {
    globalThis.fetch = realFetch
  }
  return received
}
