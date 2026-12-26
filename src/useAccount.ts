import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

type Account =
  | 'loading'
  | 'visitor'
  /** Has confirmed their email, but has not given their details yet. */
  | 'unfinished'
  | 'member'
  | 'unreachable'

/** Who is using the app. It follows along when they sign in or out. */
export function useAccount() {
  const [userId, setUserId] = useState<string | null>()
  const [profile, setProfile] = useState<{ of: string; account: Account }>()

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => setUserId(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  const refresh = useCallback(async () => {
    if (!userId) return
    // Tried once, because the member can press "try again" sooner than the automatic tries would finish.
    const { data, error } = await supabase.from('my_profile').select('name').retry(false).maybeSingle()
    setProfile({ of: userId, account: error ? 'unreachable' : data ? 'member' : 'unfinished' })
  }, [userId])

  useEffect(() => {
    refresh()
  }, [refresh])

  let account: Account = 'loading'
  if (userId === null) account = 'visitor'
  else if (profile && profile.of === userId) account = profile.account
  return { account, refresh }
}
