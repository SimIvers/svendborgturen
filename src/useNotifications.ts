import { useCallback, useEffect, useState } from 'react'
import { connectPhone, phoneState, type PhoneState } from './phone'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import type { Problem } from './text'

/**
 * Whether the member gets notifications on this phone, and whether they want new-trip alerts.
 * It is looked up again when `visit` changes.
 */
export function useNotifications(visit?: string) {
  /** Undefined until we know. */
  const [phone, setPhone] = useState<PhoneState>()
  const [wantsAlerts, setWantsAlerts] = useState<boolean>()
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem>()

  const connect = useCallback(async (key: string, isFailing = false) => {
    try {
      const error = await connectPhone(key)
      if (!error) return setPhone(isFailing ? 'failing' : 'on')
      setProblem(problemFrom(error))
    } catch {
      // The phone's own service refused, for example because it has no connection.
      setProblem('phone_not_connected')
    }
    setPhone('off')
  }, [])

  const load = useCallback(async () => {
    setProblem(undefined)
    const { data, error, status } = await supabase.from('my_notifications').select().retry(false).single()
    if (error) return setProblem(problemFrom({ ...error, status }))
    const key: string | null = data.push_public_key
    setWantsAlerts(data.new_trip_alerts)
    setPublicKey(key)
    const state = phoneState(key)
    if (state === 'on' && key) await connect(key, data.phone_is_failing)
    else setPhone(state)
  }, [connect])

  useEffect(() => {
    load()
    // They may have changed the phone's settings in the meantime.
    const refresh = () => {
      if (!document.hidden) load()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [load, visit])

  /** Asks for permission. Call it straight from a tap, or an iPhone refuses to ask. */
  const turnOn = useCallback(async () => {
    if (!publicKey) return
    setProblem(undefined)
    await Notification.requestPermission()
    const state = phoneState(publicKey)
    if (state === 'on') await connect(publicKey)
    else setPhone(state)
  }, [publicKey, connect])

  const changeAlerts = useCallback(async (isOn: boolean) => {
    setProblem(undefined)
    setWantsAlerts(isOn)
    const { error, status } = await supabase.rpc('set_new_trip_alerts', { is_on: isOn })
    if (!error) return true
    setWantsAlerts(!isOn)
    setProblem(problemFrom({ ...error, status }))
    return false
  }, [])

  return { phone, wantsAlerts, problem, load, turnOn, changeAlerts }
}

export type Notifications = ReturnType<typeof useNotifications>
