import { useCallback, useEffect, useState } from 'react'
import type { Address } from './addresses'
import { savedAddress } from './details'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import type { Problem } from './text'

interface Profile {
  name: string
  phone: string
  email: string
  address?: Address
  /** The number of seats on the last trip they posted. */
  lastSeats: number | null
}

/** The member's own profile. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile>()
  const [problem, setProblem] = useState<Problem>()

  const load = useCallback(async () => {
    setProblem(undefined)
    const [{ data, error, status }, { data: account }] = await Promise.all([
      supabase.from('my_profile').select('name, phone, street, house_number, town, last_seats').retry(false).single(),
      supabase.auth.getSession(),
    ])
    if (error) setProblem(problemFrom({ ...error, status }))
    else {
      const { name, phone, last_seats: lastSeats } = data
      setProfile({ name, phone, email: account.session?.user.email ?? '', address: savedAddress(data), lastSeats })
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { profile, problem, load }
}
