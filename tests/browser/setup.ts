import { makeSenderKeys } from '../../scripts/make-sender-keys'
import { waitForEmailText } from '../emails'
import { connect } from '../made-up-people'
import { database } from './people'

/** Runs once, before all browser tests. */
export default async function setUp() {
  await waitForEmailText(database())

  // What a release does once, so that phones can be connected. The program in program.ts gets the other half.
  const { row, secrets } = await makeSenderKeys()
  const { error } = await connect(database(), database().secretKey).from('sender').upsert({ only_row: true, ...row })
  if (error) throw error
  process.env.TEST_SENDER_KEYS = JSON.stringify(secrets)
}
