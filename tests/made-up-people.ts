import { createClient, type SupabaseClientOptions } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import type { Connection } from '../supabase/local/connection'
import { madeUpEmail } from './emails'

export const details = { name: 'Asta Prøvesen', phone: '12 34 56 78', is_adult: true }

type Options = Pick<SupabaseClientOptions<'public'>, 'global'>

export function connect({ url }: Connection, key: string, options: Options = {}) {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, ...options })
}

/** Someone who has confirmed their email and chosen a password, but not given their details. */
export async function createAccount(connection: Connection) {
  const login = { email: madeUpEmail(), password: randomUUID() }
  const { error } = await connect(connection, connection.secretKey).auth.admin.createUser({
    ...login,
    email_confirm: true,
  })
  if (error) throw error
  return login
}

/** Someone who has finished signing up. */
export async function createMember(connection: Connection) {
  const login = await createAccount(connection)
  const member = connect(connection, connection.publicKey)
  const signedIn = await member.auth.signInWithPassword(login)
  if (signedIn.error) throw signedIn.error
  const { error } = await member.rpc('complete_sign_up', details)
  if (error) throw error
  return login
}
