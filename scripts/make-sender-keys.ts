/**
 * Makes the keys that notifications need, and writes them to two files in a folder:
 *   node scripts/make-sender-keys.ts <folder>
 * secrets.json goes to Cloudflare. sender.sql goes to the database and holds nothing secret.
 * scripts/release.sh runs it once for each version. Never print the keys: GitHub's log is public.
 */
import { createHash, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function makeSenderKeys() {
  // What phones' notification services call VAPID keys.
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url')
  // Lets the program at Cloudflare collect messages from the database, and nothing else.
  const senderKey = randomBytes(32).toString('base64url')
  return {
    secrets: { SENDER_KEY: senderKey, PUSH_PUBLIC_KEY: publicKey, PUSH_PRIVATE_KEY: d! },
    row: { key_hash: createHash('sha256').update(senderKey).digest('hex'), push_public_key: publicKey },
  }
}

if (import.meta.main) {
  const folder = process.argv[2]
  if (!folder) throw new Error('Say which folder to write the files in')
  const { secrets, row } = await makeSenderKeys()
  writeFileSync(join(folder, 'secrets.json'), JSON.stringify(secrets), { mode: 0o600 })
  writeFileSync(
    join(folder, 'sender.sql'),
    `insert into public.sender (key_hash, push_public_key) values ('${row.key_hash}', '${row.push_public_key}')
on conflict (only_row) do update set key_hash = excluded.key_hash, push_public_key = excluded.push_public_key;\n`,
  )
}
