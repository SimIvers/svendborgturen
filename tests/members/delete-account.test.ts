import { beforeEach, describe, expect, inject, test } from 'vitest'
import { connect, details, madeUpName } from '../made-up-people'
import { makePhone } from '../push'
import { codeFor, setClock, signedInMember, visitor } from './people'
import {
  book,
  bookedTrip,
  cancel,
  cancelled,
  drives,
  find,
  joined,
  leave,
  memberWithContactDetails,
  post,
  postedTrip,
  type Person,
} from './trips'

const database = inject('database')
const owner = connect(database, database.secretKey)

const before = '2027-01-04T06:00:00+01:00'
const underWay = '2027-01-04T07:45:00+01:00'

beforeEach(() => setClock(before))

async function deleteAccount(person: Person) {
  const { error } = await person.rpc('delete_my_account')
  if (error) throw error
}

async function news(person: Person) {
  const { data, error } = await person.from('my_trip_news').select().order('id')
  if (error) throw error
  return data
}

/** Everything the database has about a trip. Members can't read it, so this uses the owner's key. */
async function savedAbout(trip_id: string) {
  const { data, error } = await owner.from('trips').select('*, bookings(*), trip_news(*), messages(*)').eq('id', trip_id).single()
  if (error) throw error
  return data
}

describe('a driver who deletes their account', () => {
  test('cancels their upcoming trips, and the passengers are told without learning who it was', async () => {
    const { id, name, driver, passenger } = await bookedTrip()

    await deleteAccount(driver)

    expect((await joined(passenger)).data).toEqual([])
    expect((await cancelled(passenger)).data).toMatchObject([
      // Empty texts, because the previous version of the app would show null as a word.
      { id, is_mine: false, street: 'Møllergade', house_number: '', message: null, contacts: [], other_passengers: [] },
    ])
    expect(await news(passenger)).toMatchObject([{ kind: 'cancelled', trip_id: id, driver_name: '', message: null }])
    expect((await find(passenger, name)).data).toEqual([])
    expect((await book(await signedInMember(), id)).error?.message).toBe('trip_cancelled')
  })

  test('leaves the passengers free to book another trip at the same time', async () => {
    const [{ driver, passenger }, { id: another }] = await Promise.all([bookedTrip(), postedTrip()])

    await deleteAccount(driver)

    expect((await book(passenger, another)).error).toBeNull()
  })

  test('is taken out of a trip they had cancelled, together with what they wrote', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await cancel(driver, id, 'Ring til mig på 12 34 56 78.')

    await deleteAccount(driver)

    expect((await cancelled(passenger)).data).toMatchObject([{ id, message: null, contacts: [] }])
    expect(await news(passenger)).toMatchObject([{ kind: 'cancelled', driver_name: '', message: null }])
  })
})

describe('a passenger who deletes their account', () => {
  test('frees their seat, and the driver is told without learning who it was', async () => {
    const { id, name, driver, passenger } = await bookedTrip({ seats: 1 })

    await deleteAccount(passenger)

    expect((await drives(driver)).data).toMatchObject([{ id, passengers: [] }])
    expect(await news(driver)).toMatchObject([{ kind: 'left', trip_id: id, passenger_name: '', message: null }])
    const member = await signedInMember()
    expect((await find(member, name)).data).toMatchObject([{ seats_left: 1 }])
    expect((await book(member, id)).error).toBeNull()
  })

  test('is told about once for each trip, also if they had left it before', async () => {
    const [{ id, driver, passenger }, second] = await Promise.all([bookedTrip(), signedInMember()])
    await leave(passenger, id, 'Mit møde er aflyst.')
    await book(passenger, id)
    await book(second, id)

    await deleteAccount(passenger)
    await deleteAccount(second)

    // One line for each of the two people.
    expect(await news(driver)).toMatchObject([
      { kind: 'left', passenger_name: '', message: null },
      { kind: 'left', passenger_name: '', message: null },
    ])
    expect(await news(driver)).toHaveLength(2)
  })

  test('who had just left does not take the news with them, only what they wrote', async () => {
    const { id, driver, passenger } = await bookedTrip()
    await leave(passenger, id, 'Mit møde er aflyst.')

    await deleteAccount(passenger)

    expect(await news(driver)).toMatchObject([{ kind: 'left', passenger_name: '', message: null }])
    expect(await news(driver)).toHaveLength(1)
  })

  test('disappears for the driver and the other passengers of a cancelled trip', async () => {
    const [{ id, driver, passenger }, second] = await Promise.all([bookedTrip(), signedInMember()])
    await book(second, id)
    await cancel(driver, id)

    await deleteAccount(passenger)

    expect((await cancelled(driver)).data).toMatchObject([{ is_mine: true, contacts: [{ name: details.name }] }])
    expect((await cancelled(second)).data).toMatchObject([{ is_mine: false, other_passengers: [] }])
  })
})

describe('deleting an account', () => {
  test('removes the member from trips that have departed, but keeps what statistics need', async () => {
    const [driver, passenger, second] = await Promise.all([
      memberWithContactDetails('11 11 11 11'),
      memberWithContactDetails('22 22 22 22'),
      memberWithContactDetails('33 33 33 33'),
    ])
    await post(driver.person)
    const [{ id }] = (await drives(driver.person)).data!
    await book(passenger.person, id)
    await book(second.person, id)
    const { id: driverId } = (await driver.person.auth.getUser()).data.user!
    const { id: passengerId } = (await passenger.person.auth.getUser()).data.user!

    setClock(underWay)
    await deleteAccount(passenger.person)

    expect((await drives(driver.person)).data).toMatchObject([{ id, passengers: [{ name: second.name }] }])
    expect((await joined(second.person)).data).toMatchObject([{ id, other_passengers: [] }])
    // It is too late to cancel or leave, so there is no news.
    expect((await news(driver.person)).map(({ kind, passenger_name }) => [kind, passenger_name])).toEqual([
      ['booked', second.name],
    ])

    await deleteAccount(driver.person)

    expect((await joined(second.person)).data).toEqual([])
    expect(await news(second.person)).toEqual([])
    const saved = await savedAbout(id)
    expect(saved).toMatchObject({
      direction: 'to_nyborg',
      departs_at: '2027-01-04T06:30:00+00:00',
      street: 'Møllergade',
      town: '5700 Svendborg',
      house_number: null,
      seats: 3,
      is_cancelled: false,
    })
    expect(saved.bookings).toHaveLength(2)
    for (const gone of [driverId, passengerId]) expect(JSON.stringify(saved)).not.toContain(gone)
  })

  test('removes the profile, the phones and the sign-in, everywhere', async () => {
    const { person, email } = await memberWithContactDetails('11 11 11 11')
    const { id } = (await person.auth.getUser()).data.user!
    const phone = makePhone().connection
    await person.rpc('connect_phone', phone)
    const otherPhone = visitor()
    await otherPhone.auth.signInWithOtp({ email })
    await otherPhone.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })
    expect((await otherPhone.from('my_profile').select()).data).toHaveLength(1)

    await deleteAccount(person)

    expect((await owner.from('members').select().eq('id', id)).data).toEqual([])
    expect((await owner.from('phones').select().eq('endpoint', phone.endpoint)).data).toEqual([])
    expect((await owner.auth.admin.getUserById(id)).error?.code).toBe('user_not_found')
    for (const signedIn of [person, otherPhone]) {
      expect((await signedIn.from('my_profile').select()).data).toEqual([])
      expect((await signedIn.from('upcoming_trips').select()).data).toEqual([])
      expect((await signedIn.auth.refreshSession()).data.session).toBeNull()
      // What is left of the sign-in can't bring the account back, or connect a phone.
      expect((await signedIn.rpc('complete_sign_up', details)).error).not.toBeNull()
      expect((await signedIn.rpc('connect_phone', phone)).error?.message).toBe('not_a_member')
    }
  })

  test('lets them sign up again with the same email, as someone new', async () => {
    const { driver, passenger } = await bookedTrip()
    const { email } = (await driver.auth.getUser()).data.user!
    await deleteAccount(driver)

    const again = visitor()
    await again.auth.signInWithOtp({ email: email! })
    const { error } = await again.auth.verifyOtp({ email: email!, token: await codeFor(email!), type: 'email' })

    expect(error).toBeNull()
    expect((await again.from('my_profile').select()).data).toEqual([])
    expect((await again.rpc('complete_sign_up', details)).error).toBeNull()
    expect((await cancelled(again)).data).toEqual([])
    expect((await cancelled(passenger)).data).toHaveLength(1)
  })

  test('can be asked for again if the answer got lost', async () => {
    const member = await signedInMember()
    await deleteAccount(member)

    expect((await member.rpc('delete_my_account')).error).toBeNull()
  })

  test('leaves everyone else as they were', async () => {
    const [{ driver, passenger }, member] = await Promise.all([bookedTrip(), signedInMember()])

    await deleteAccount(member)

    expect((await drives(driver)).data).toMatchObject([{ passengers: [{ name: details.name }] }])
    expect((await joined(passenger)).data).toHaveLength(1)
  })

  test('is only for the member themselves', async () => {
    const member = await signedInMember()
    const { id } = (await member.auth.getUser()).data.user!

    expect((await visitor().rpc('delete_my_account')).error?.code).toBe('42501')
    for (const person of [visitor(), await signedInMember()]) {
      expect((await person.rpc('close_account', { member_id: id })).error?.code).toBe('42501')
    }
    expect((await member.from('my_profile').select()).data).toHaveLength(1)
  })

  test('tells people also when the owner deletes the account at Supabase', async () => {
    const { driver, passenger } = await bookedTrip()
    const { id } = (await driver.auth.getUser()).data.user!

    const { error } = await owner.auth.admin.deleteUser(id)

    expect(error).toBeNull()
    expect(await news(passenger)).toMatchObject([{ kind: 'cancelled' }])
  })

  test('works while others book, leave and delete theirs at the same moment, and nobody is left waiting', async () => {
    const days = Array.from({ length: 6 }, (_, index) => `2027-02-0${index + 1}`)
    const name = madeUpName()
    const [driver, booker, leaver, deleter] = await Promise.all([
      signedInMember(name),
      signedInMember(),
      signedInMember(),
      signedInMember(),
    ])
    for (const day of days) await post(driver, { day })
    const ids = (await drives(driver)).data!.map(({ id }) => id as string)
    for (const id of ids) {
      await book(leaver, id)
      await book(deleter, id)
    }

    const [first, second, ...others] = await Promise.all([
      driver.rpc('delete_my_account'),
      deleter.rpc('delete_my_account'),
      ...ids.flatMap((id) => [book(booker, id), leave(leaver, id)]),
    ])

    expect([first.error, second.error]).toEqual([null, null])
    for (const { error } of others) expect([undefined, 'trip_cancelled']).toContain(error?.message)
    for (const person of [booker, leaver]) {
      expect((await joined(person)).data).toEqual([])
      const seen = (await cancelled(person)).data!.map(({ id }) => id)
      expect((await news(person)).map(({ trip_id }) => trip_id).sort()).toEqual(seen.sort())
    }
    const booked = others.filter(({ error }, index) => index % 2 === 0 && !error)
    expect((await cancelled(booker)).data).toHaveLength(booked.length)
  })
})
