import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { text } from './text'
import { dayName, dayOf, timeOf } from './time'
import { useTrips, type TripNews } from './trips'
import { keepOpen } from './useNewRelease'

/** Where this phone remembers what a member has looked at. The database doesn't know: docs/adr/0001. */
const placeFor = (memberId: string) => `seen-news-${memberId}`

/** What has happened on the member's own trips, and which of it they have not looked at. */
function useTripNews() {
  const { trips: news, problem, load } = useTrips('my_trip_news')
  /** Undefined until we know who is signed in. */
  const [memberId, setMemberId] = useState<string>()
  const [seen, setSeen] = useState<number[]>([])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return
      const { id } = data.session.user
      setSeen(JSON.parse(localStorage.getItem(placeFor(id)) ?? '[]'))
      setMemberId(id)
    })
  }, [])

  const unseen = (memberId && news?.filter(({ id }) => !seen.includes(id))) || []

  const markAsSeen = useCallback(() => {
    if (!memberId || !news) return
    // News that is out of date is forgotten here too, so the list stays short.
    const ids = news.map(({ id }) => id)
    localStorage.setItem(placeFor(memberId), JSON.stringify(ids))
    setSeen(ids)
  }, [memberId, news])

  return { news, problem, load, unseen, markAsSeen }
}

const TripNewsContext = createContext<ReturnType<typeof useTripNews> | null>(null)

export function TripNewsProvider({ children }: { children: ReactNode }) {
  return <TripNewsContext value={useTripNews()}>{children}</TripNewsContext>
}

/** Only for the screens with tabs. */
export const useNews = () => useContext(TripNewsContext)!

/** For My trips: what was new when the member came, or has happened since. It counts as seen once it is shown. */
export function useNewsToRead() {
  const { news, unseen, markAsSeen } = useNews()
  const [shown, setShown] = useState<number[]>([])
  useEffect(() => {
    if (!unseen.length) return
    setShown([...shown, ...unseen.map(({ id }) => id)])
    markAsSeen()
  })
  return news?.filter(({ id }) => shown.includes(id)) ?? []
}

export function NewsList({ news }: { news: TripNews[] }) {
  const id = useId()
  if (!news.length) return
  return (
    <section {...keepOpen} className="news" aria-labelledby={id}>
      <h2 id={id}>{text.news.title}</h2>
      <ul>
        {news.map((item) => {
          const { title, lines } = wording(item)
          return (
            <li key={item.id}>
              <p className="news-title">{title}</p>
              {lines.map((line) => line && <p key={line}>{line}</p>)}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Close to what a notification says, see worker/notifications.ts. */
function wording(news: TripNews): { title: string; lines: (string | false | null)[] } {
  const { ownTrip, newTripAlert } = text
  const name = ownTrip.name[news.direction]
  const [day, departure] = [dayName(dayOf(news.departs_at)), timeOf(news.departs_at)]
  const when = ownTrip.when(day, departure)
  const message = news.message && ownTrip.written(news.message)
  switch (news.kind) {
    case 'booked':
    case 'left':
      return { title: ownTrip[news.kind](news.passenger_name || ownTrip.someone), lines: [name, when, message] }
    case 'changed':
      return {
        title: ownTrip.changed(name),
        lines: [
          newTripAlert.when(day, departure, timeOf(news.arrives_at)),
          news.overlaps && ownTrip.overlaps,
          `${news.street}, ${news.town}`,
          ownTrip.driver(news.driver_name),
        ],
      }
    case 'cancelled':
      return { title: ownTrip.cancelled(name), lines: [when, message, news.driver_name && ownTrip.driver(news.driver_name)] }
  }
}
