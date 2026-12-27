import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: publicKey } = import.meta.env

// The public key can be seen by anyone. The rules in the database decide what it gives access to.
export const supabase = createClient(url, publicKey, {
  // People sign in with codes and passwords, never with a link.
  auth: { detectSessionInUrl: false },
})

/** A sign-in that isn't saved and that the rest of the app doesn't notice. */
export const createTemporaryClient = () =>
  createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'temporary' },
  })
