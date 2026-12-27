import { useEffect } from 'react'
import { useNavigate } from 'react-router'

/** Goes where a notification leads when it is tapped while the app is open. See public/service-worker.js. */
export function useNotificationTaps() {
  const navigate = useNavigate()
  useEffect(() => {
    const { serviceWorker } = navigator
    if (!serviceWorker) return
    const follow = ({ data }: MessageEvent) => {
      if (typeof data?.open === 'string') navigate(data.open)
    }
    serviceWorker.addEventListener('message', follow)
    serviceWorker.startMessages()
    return () => serviceWorker.removeEventListener('message', follow)
  }, [navigate])
}
