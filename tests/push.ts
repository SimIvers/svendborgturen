import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from 'node:crypto'

/** Made-up phones. The name looks like one of Apple's, or the database would refuse it, but nothing is ever sent there. */
const pushService = 'https://made-up.push.apple.com'

/** A phone as its notification service sees it, which can read the messages sent to it. */
export function makePhone() {
  const pair = createECDH('prime256v1')
  const p256dh = pair.generateKeys('base64url')
  const auth = randomBytes(16)
  return {
    connection: { endpoint: `${pushService}/${randomUUID()}`, p256dh, auth: auth.toString('base64url') },
    /** Written from the standards, RFC 8291 and 8188, and not with the component that the sender uses. */
    read(body: Buffer) {
      const [salt, keyLength] = [body.subarray(0, 16), body[20]!]
      const senderPublic = body.subarray(21, 21 + keyLength)
      const sealed = body.subarray(21 + keyLength)
      const derive = (key: Buffer, salt: Buffer, info: Buffer, length: number) =>
        Buffer.from(hkdfSync('sha256', key, salt, info, length))
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), senderPublic])
      const key = derive(pair.computeSecret(senderPublic), auth, info, 32)
      const decipher = createDecipheriv(
        'aes-128-gcm',
        derive(key, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
        derive(key, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
      )
      decipher.setAuthTag(sealed.subarray(-16))
      const padded = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()])
      return JSON.parse(padded.subarray(0, padded.lastIndexOf(2)).toString()) as Notice
    },
  }
}

export type Phone = ReturnType<typeof makePhone>

export interface Notice {
  title: string
  body: string
  open: string
  tag: string
}
