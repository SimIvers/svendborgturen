import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest'
import { makeSenderKeys } from '../../scripts/make-sender-keys'
import { localConnection, type Connection } from '../../supabase/local/connection'
import { address, connect, createMember, details, madeUpName } from '../made-up-people'

// Practises a whole restore: a backup of the local database goes into a second, empty one, and members sign in there.
// It needs the program age, which does the encryption: https://github.com/FiloSottile/age#installation

const run = promisify(execFile)
const database = inject('database')
const owner = connect(database, database.secretKey)

let folder: string
let files: string
let keys: { BACKUP_PUBLIC_KEY: string; BACKUP_SECRET_KEY: string }
let restored: Connection
let report: string

const inDatabase = ({ databaseUrl }: Connection, extra: object = {}) => ({
  env: { ...process.env, GITHUB_OUTPUT: '', DATABASE_URL: databaseUrl, ...keys, ...extra },
  maxBuffer: 10_000_000,
})
const backup = (...what: string[]) => run('backup/backup.sh', what, inDatabase(database))
const restore = (extra: object = {}) => run('backup/restore.sh', [files], inDatabase(restored, extra))

/** What a script said when it refused. */
async function refusal(attempt: Promise<unknown>) {
  const failure = await attempt.then(
    () => { throw new Error('It was not refused') },
    (error: { stdout: string; stderr: string }) => error,
  )
  return failure.stdout + failure.stderr
}

const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60_000)
const dayOf = (moment: Date) => moment.toLocaleDateString('sv', { timeZone: 'Europe/Copenhagen' })

async function newMember() {
  const name = madeUpName()
  const login = await createMember(database, name)
  const person = await signIn(database, login)
  return { name, login, person, id: (await person.auth.getUser()).data.user!.id }
}

async function signIn(where: Connection, login: { email: string; password: string }) {
  const person = connect(where, where.publicKey)
  const { error } = await person.auth.signInWithPassword(login)
  if (error) throw error
  return person
}

type Person = Awaited<ReturnType<typeof signIn>>

async function postTrip(driver: Person, moment: Date) {
  const { error } = await driver.rpc('post_trip', {
    direction: 'to_nyborg', day: dayOf(moment), departure: '07:30', ...address, seats: 3,
  })
  if (error) throw error
  return (await driver.from('trips_i_drive').select().single()).data!.id as string
}

let driver: Awaited<ReturnType<typeof newMember>>
let passenger: typeof driver
let deletedLater: typeof driver
let removedLater: typeof driver
let deletedByMistake: typeof driver
let removedAfterMistake: typeof driver
let tripId: string
let oldTripId: string
let mistakeAt: string

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'svendborgturen-restore-'))
  files = await mkdtemp(join(tmpdir(), 'svendborgturen-backup-'))
  const { stdout } = await run('age-keygen')
  keys = {
    BACKUP_PUBLIC_KEY: /age1\w+/.exec(stdout)![0],
    BACKUP_SECRET_KEY: /AGE-SECRET-KEY-1\w+/.exec(stdout)![0],
  }

  ;[driver, passenger, deletedLater, removedLater, deletedByMistake, removedAfterMistake] = await Promise.all([
    newMember(), newMember(), newMember(), newMember(), newMember(), newMember(),
  ])
  tripId = await postTrip(driver.person, daysFromNow(3))
  for (const { person } of [passenger, deletedLater]) {
    const { error } = await person.rpc('book_seat', { trip_id: tripId })
    if (error) throw error
  }
  // More than 30 days have passed since this trip, and its driver still has an account after the restore.
  oldTripId = await postTrip(deletedByMistake.person, daysFromNow(2))
  await owner.from('trips').update({ departs_at: daysFromNow(-31).toISOString() }).eq('id', oldTripId)

  await backup('data', files)

  await deletedLater.person.rpc('delete_my_account')
  const { error } = await owner.rpc('remove_member', { member_id: removedLater.id, name: removedLater.name })
  if (error) throw error
  // The mistake happens in a later minute than the two above, because the time is given in whole minutes.
  mistakeAt = `${new Date(Date.now() + 60_000).toISOString().slice(0, 16)}Z`
  await owner.auth.admin.deleteUser(deletedByMistake.id)
  await owner.from('closed_accounts').update({ closed_at: daysFromNow(1).toISOString() }).eq('id', deletedByMistake.id)
  // Someone the owner removes after the mistake must stay out all the same.
  await owner.rpc('remove_member', { member_id: removedAfterMistake.id, name: removedAfterMistake.name })
  await owner.from('closed_accounts').update({ closed_at: daysFromNow(1).toISOString() }).eq('id', removedAfterMistake.id)
  await backup('closed-accounts', files)

  await run('backup/empty-database.sh', ['start', folder])
  restored = localConnection(folder)
  report = (await restore({ CLOSED_BEFORE: mistakeAt })).stdout
}, 300_000)

afterAll(async () => {
  await run('backup/empty-database.sh', ['stop', folder])
  await Promise.all([folder, files].map((path) => rm(path, { recursive: true, force: true })))
}, 60_000)

describe('the files', () => {
  test('are all encrypted', async () => {
    expect((await readdir(files)).sort()).toEqual(['closed-accounts.age', 'data.sql.gz.age', 'removed-emails-key.age'])
    for (const file of await readdir(files)) {
      expect((await readFile(join(files, file))).subarray(0, 21).toString()).toBe('age-encryption.org/v1')
    }
  })

  test('are not made with a secret key given by mistake, and the key is not shown', async () => {
    const said = await refusal(run('backup/backup.sh', ['data', files], inDatabase(database, { BACKUP_PUBLIC_KEY: keys.BACKUP_SECRET_KEY })))
    expect(said).toContain('BACKUP_PUBLIC_KEY must be the public key')
    expect(said).not.toContain(keys.BACKUP_SECRET_KEY)
  })

  test('can not be opened with another key', async () => {
    const { stdout } = await run('age-keygen')
    const said = await refusal(restore({ BACKUP_SECRET_KEY: /AGE-SECRET-KEY-1\w+/.exec(stdout)![0] }))
    expect(said).toContain("data.sql.gz.age can't be opened. Is the key the right one?")
  })
})

describe('after a restore', () => {
  test('members sign in with their password and find their trips and bookings', async () => {
    const [driverAgain, passengerAgain] = await Promise.all([signIn(restored, driver.login), signIn(restored, passenger.login)])

    const { data } = await driverAgain.from('trips_i_drive').select().single()
    expect(data).toMatchObject({ id: tripId, street: address.street, house_number: address.house_number })
    expect(data!.passengers).toMatchObject([{ name: passenger.name }])
    expect((await passengerAgain.from('my_profile').select('phone').single()).data).toEqual({ phone: details.phone })
    expect((await passengerAgain.from('trips_i_joined').select().single()).data).toMatchObject({ id: tripId })
  })

  test('the app works on: a member can post a trip and another can book it', async () => {
    const [driverAgain, passengerAgain] = await Promise.all([signIn(restored, passenger.login), signIn(restored, driver.login)])
    const id = await postTrip(driverAgain, daysFromNow(9))
    expect((await passengerAgain.rpc('book_seat', { trip_id: id })).error).toBeNull()
  })

  test('an account that was deleted since the backup is gone', async () => {
    await expect(signIn(restored, deletedLater.login)).rejects.toThrow('Invalid login credentials')
    const restoredOwner = connect(restored, restored.secretKey)
    expect((await restoredOwner.from('members').select().eq('id', deletedLater.id)).data).toEqual([])
  })

  test('a member who was removed since the backup is gone, and the same email can not sign up again', async () => {
    await expect(signIn(restored, removedLater.login)).rejects.toThrow('Invalid login credentials')
    const restoredOwner = connect(restored, restored.secretKey)
    const { error } = await restoredOwner.auth.admin.createUser({ ...removedLater.login, email_confirm: true })
    expect(error).toBeNull()
    const again = await signIn(restored, removedLater.login)
    expect((await again.rpc('complete_sign_up', details)).error?.message).toBe('email_refused')
  })

  test('an account that was deleted by the mistake is back', async () => {
    await expect(signIn(restored, deletedByMistake.login)).resolves.toBeDefined()
  })

  test('a member who was removed after the mistake stays out', async () => {
    await expect(signIn(restored, removedAfterMistake.login)).rejects.toThrow('Invalid login credentials')
  })

  test('trips older than 30 days have nothing personal', async () => {
    const restoredOwner = connect(restored, restored.secretKey)
    const { data } = await restoredOwner.from('trips').select('driver_id, house_number, street').eq('id', oldTripId).single()
    expect(data).toEqual({ driver_id: null, house_number: null, street: address.street })
  })

  test('the first release makes new keys, because nobody has the old ones for this database', async () => {
    expect((await connect(restored, restored.publicKey).rpc('push_public_key')).data).toBeNull()
  })

  test('the log says how much came back, without naming anyone', () => {
    expect(report).toMatch(/\d+ accounts, \d+ members, \d+ trips and \d+ bookings/)
    for (const { name, login } of [driver, passenger, deletedLater]) {
      expect(report).not.toContain(name)
      expect(report).not.toContain(login.email)
    }
  })

  test('nothing can be restored on top of it', async () => {
    expect(await refusal(restore())).toContain('The database is not new and empty, so nothing was changed.')
  })
})

// GitHub starts these jobs up to 11 hours late, and leaves many of the hourly ones out. That is no reason for an email.
test.each([
  { job: 'backup', stillFine: 35, late: 37 },
  { job: 'closed_accounts', stillFine: 25, late: 27 },
])('the owner is warned when $job is really late, but only once backups have been set up', async ({ job, stillFine, late }) => {
  const sender = await makeSenderKeys()
  const { error } = await owner.from('sender').upsert(sender.row)
  if (error) throw error
  const isLate = async (hoursAgo: number) => {
    const finished_at = new Date(Date.now() - hoursAgo * 60 * 60_000).toISOString()
    await owner.from('jobs').update({ finished_at }).eq('name', job)
    return reported()
  }
  const reported = async () => {
    const { data, error } = await owner.rpc('problems_to_report', { sender_key: sender.secrets.SENDER_KEY })
    if (error) throw error
    return data.some((problem: { job: string }) => problem.job === job)
  }
  await owner.from('jobs').delete().eq('name', job)
  expect(await reported()).toBe(false)

  await backup('finished', job)
  expect(await isLate(stillFine)).toBe(false)
  expect(await isLate(late)).toBe(true)

  await backup('finished', job)
  expect(await reported()).toBe(false)
  await owner.from('jobs').delete().eq('name', job)
})
