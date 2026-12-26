import { createClient } from '@supabase/supabase-js'

// The public key can be seen by anyone. The rules in the database decide what it gives access to.
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLIC_KEY, {
  // People sign in with codes and passwords, never with a link.
  auth: { detectSessionInUrl: false },
})
