import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import type { Connection } from '../supabase/local/connection'

export const madeUpEmail = () => `${randomUUID()}@example.com`

/** The texts of the emails sent to an address, newest first. */
async function emailsTo(mailUrl: string, email: string) {
  const query = encodeURIComponent(`to:"${email}"`)
  const found = await (await fetch(`${mailUrl}/api/v1/search?query=${query}`)).json()
  return Promise.all(
    found.messages.map(async ({ ID }: { ID: string }) => {
      const email = await (await fetch(`${mailUrl}/api/v1/message/${ID}`)).json()
      return email.Text as string
    }),
  ) as Promise<string[]>
}

/** Waits until this many codes have been emailed to an address, and returns the newest. */
export async function emailedCode({ mailUrl }: Connection, email: string, count = 1) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const texts = await emailsTo(mailUrl, email)
    if (texts.length >= count) {
      const code = texts[0]!.match(/^\d{6}$/m)?.[0]
      if (!code) throw new Error(`There is no code in the email:\n${texts[0]}`)
      return code
    }
    await pause(100)
  }
  throw new Error(`Fewer than ${count} emails were sent to ${email}`)
}

/** Supabase uses its own English emails for some seconds after it starts, until it has read ours. */
export async function waitForEmailText(connection: Connection) {
  const { auth } = createClient(connection.url, connection.secretKey, { auth: { persistSession: false } })

  async function isLoaded(hasAccount: boolean) {
    // A new address each time, because a second email to the same one too soon is refused.
    const email = madeUpEmail()
    if (hasAccount) {
      const { error } = await auth.admin.createUser({ email, email_confirm: true })
      if (error) throw error
    }
    const { error } = await auth.signInWithOtp({ email })
    if (error) throw error
    return emailedCode(connection, email).then(
      () => true,
      () => false,
    )
  }

  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await isLoaded(true)) && (await isLoaded(false))) return
    await pause(1000)
  }
  throw new Error('The Danish email text was not loaded.')
}
