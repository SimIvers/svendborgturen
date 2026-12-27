import { isAuthRetryableFetchError, isAuthSessionMissingError } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

type Account =
  | 'loading'
  | 'visitor'
  /** Has confirmed their email, but has not given their details yet. */
  | 'unfinished'
  | 'member'
  | 'unreachable'

/** How long someone looks at an empty screen before we say that there is no connection. */
const patience = 5000

/** Who is using the app. It follows along when they sign in or out. */
export function useAccount() {
  // undefined until we know, and null for a visitor.
  const [userId, setUserId] = useState<string | null>()
  const [profile, setProfile] = useState<{ of: string; account: Account }>()
  const [isSlow, setIsSlow] = useState(false)

  const findUser = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession()
    // Without a connection, a saved sign-in can't be renewed. They are still signed in,
    // so don't treat them as a visitor.
    if (isAuthRetryableFetchError(error)) setIsSlow(true)
    else setUserId(data.session?.user.id ?? null)
  }, [])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setUserId(session.user.id)
      else if (event === 'SIGNED_OUT') setUserId(null)
    })
    findUser()
    return () => data.subscription.unsubscribe()
  }, [findUser])

  const findProfile = useCallback(async () => {
    if (!userId) return
    // Tried once, because the member can press "try again" sooner than the automatic tries would finish.
    const { data, error } = await supabase.from('my_profile').select('name').retry(false).maybeSingle()
    if (!error && !data) {
      // They haven't finished signing up, or the account was deleted on another phone. Then this sign-in is over too.
      const { error: refused } = await supabase.auth.getUser()
      if (isAuthSessionMissingError(refused) || refused?.code === 'user_not_found') {
        await supabase.auth.signOut({ scope: 'local' })
        return
      }
    }
    // Accounts that nobody opens for two years are deleted after a warning. If this fails, the next time will do.
    if (data) supabase.rpc('app_opened').then()
    setProfile({ of: userId, account: error ? 'unreachable' : data ? 'member' : 'unfinished' })
  }, [userId])

  useEffect(() => {
    findProfile()
  }, [findProfile])

  let account: Account = 'loading'
  if (userId === null) account = 'visitor'
  else if (profile && profile.of === userId) account = profile.account

  const isLoading = account === 'loading'
  useEffect(() => {
    if (!isLoading) return setIsSlow(false)
    const timer = setTimeout(() => setIsSlow(true), patience)
    return () => clearTimeout(timer)
  }, [isLoading])

  return {
    account: isLoading && isSlow ? 'unreachable' : account,
    refresh: userId ? findProfile : findUser,
  }
}
