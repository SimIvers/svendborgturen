import { Link, useNavigate } from 'react-router'
import { Form, FormLoading } from './Form'
import { longestWait, problemFrom } from './problems'
import { supabase } from './supabase'
import { text } from './text'
import { hasDeparted, isSoon } from './time'
import { Contact } from './TripParts'
import { driverOf, useTrips, type Person, type Trip } from './trips'

const page = '/min-profil'

const isUpcoming = (trip: Trip) => !hasDeparted(trip.departs_at)

/** Explains what happens when a member deletes their account, and does it. */
export function DeleteAccount() {
  const driving = useTrips('trips_i_drive')
  const joined = useTrips('trips_i_joined')
  const navigate = useNavigate()

  if (!driving.trips || !joined.trips) {
    return (
      <FormLoading
        title={text.deleteAccount.title}
        back={page}
        problem={driving.problem ?? joined.problem}
        onRetry={() => {
          driving.load()
          joined.load()
        }}
      />
    )
  }

  const iDrive = driving.trips.filter(isUpcoming)
  const iJoined = joined.trips.filter(isUpcoming)
  const others = [
    ...iDrive.map((trip) => ({ trip, people: trip.passengers })),
    ...iJoined.map((trip) => ({ trip, people: [driverOf(trip)] })),
  ]
  const hasOthers = others.some(({ people }) => people.length)
  const toCall = others.flatMap(({ trip, people }) =>
    people.filter((person) => person.phone && (!person.gets_notifications || isSoon(trip.departs_at))),
  )

  return (
    <Form
      back={page}
      title={text.deleteAccount.title}
      submitLabel={text.deleteAccount.submit}
      danger
      onSubmit={async () => {
        // It is fine to ask twice, so the member can try again if the answer got lost.
        const { error, status } = await supabase.rpc('delete_my_account').abortSignal(AbortSignal.timeout(longestWait))
        if (error) return { form: problemFrom({ ...error, status }) }
        await supabase.auth.signOut({ scope: 'local' })
        navigate('/', { replace: true, state: { accountDeleted: true } })
      }}
      extra={
        <Link to={page} className="button secondary">
          {text.deleteAccount.keep}
        </Link>
      }
    >
      <ul className="consequences">
        <li>{text.deleteAccount.details}</li>
        {iDrive.length > 0 && <li>{text.deleteAccount.driving(iDrive.length)}</li>}
        {iJoined.length > 0 && <li>{text.deleteAccount.joined(iJoined.length)}</li>}
        {hasOthers && <li>{text.deleteAccount.othersTold}</li>}
        <li>{text.deleteAccount.signedOut}</li>
      </ul>
      <p>{text.deleteAccount.final}</p>
      <CallFirst people={toCall} />
    </Form>
  )
}

/** The people who may not hear about it in time. Afterwards the member can't see how to reach them. */
function CallFirst({ people }: { people: Person[] }) {
  // Two people may share a phone, and the same person may be on several trips.
  const once = [...new Map(people.map((person) => [`${person.name} ${person.phone}`, person])).values()]
  if (!once.length) return
  return (
    <section className="note urgent tell-yourself" aria-labelledby="call-first">
      <h2 id="call-first">{text.deleteAccount.callFirst.title}</h2>
      <p>{text.deleteAccount.callFirst.explanation}</p>
      {once.map((person) => (
        <Contact key={`${person.name} ${person.phone}`} person={person} />
      ))}
    </section>
  )
}
