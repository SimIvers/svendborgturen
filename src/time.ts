/**
 * Days and times are always Danish, also when the phone is set to another time zone.
 * A day is written '2027-01-04', and a moment is anything that Date understands.
 */
import { text } from './text'

type Moment = string | number | Date

const timeZone = 'Europe/Copenhagen'
// Sweden writes dates as 2027-01-04.
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' })
const timeFormat = new Intl.DateTimeFormat('da-DK', { timeZone, hour: '2-digit', minute: '2-digit' })

export const dayOf = (moment: Moment) => dayFormat.format(new Date(moment))

/** For example '07.30'. */
export const timeOf = (moment: Moment) => timeFormat.format(new Date(moment))

/** Whether a trip departs so soon that the others on it must be called or texted about a change. */
export const isSoon = (departure: Moment) => new Date(departure).getTime() - Date.now() <= 30 * 60_000

export const hasDeparted = (departure: Moment) => new Date(departure).getTime() <= Date.now()

export const today = () => dayOf(Date.now())

// The rest calculates with whole days in UTC, where every day has 24 hours.
const noon = (day: string) => new Date(`${day}T12:00:00Z`)
const weekday = new Intl.DateTimeFormat('da-DK', { timeZone: 'UTC', weekday: 'long' })
const dayAndMonth = new Intl.DateTimeFormat('da-DK', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const monthAndYear = new Intl.DateTimeFormat('da-DK', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const capitalised = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

export function addDays(day: string, count: number) {
  const date = noon(day)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

/** 'Mandag 4. januar' */
export const dayName = (day: string) => capitalised(`${weekday.format(noon(day))} ${dayAndMonth.format(noon(day))}`)

/** 'Mandag 4. januar (i morgen)' */
export function dayTitle(day: string) {
  if (day === today()) return text.calendar.today(dayName(day))
  if (day === addDays(today(), 1)) return text.calendar.tomorrow(dayName(day))
  return dayName(day)
}

/** 'Januar 2027', for a month written '2027-01'. */
export const monthName = (month: string) => capitalised(monthAndYear.format(noon(`${month}-01`)))

export function addMonths(month: string, count: number) {
  const date = noon(`${month}-01`)
  date.setUTCMonth(date.getUTCMonth() + count)
  return date.toISOString().slice(0, 7)
}

/** Every day in a month, and how many days of its first week belong to the month before. */
export function daysIn(month: string) {
  const first = noon(`${month}-01`)
  const length = Math.round((noon(`${addMonths(month, 1)}-01`).getTime() - first.getTime()) / 86_400_000)
  return {
    days: Array.from({ length }, (_, index) => addDays(`${month}-01`, index)),
    before: (first.getUTCDay() + 6) % 7,
  }
}

/**
 * When someone arrives if they leave at this Danish day and time ('07:30').
 * The database decides the real arrival. This shows it before a trip is posted.
 * It is undefined for a time that is skipped when summer time begins.
 */
export function estimatedArrival(day: string, departure: string) {
  // Winter time first: like the database, that chooses the second of the two hours when summer time ends.
  for (const offset of ['+01:00', '+02:00']) {
    const departs = new Date(`${day}T${departure}:00${offset}`)
    if (dayOf(departs) === day && timeOf(departs) === departure.replace(':', '.')) {
      return timeOf(departs.getTime() + 40 * 60_000)
    }
  }
}
