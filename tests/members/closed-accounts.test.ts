import { randomUUID } from 'node:crypto'
import { expect, inject, test } from 'vitest'
import { connect } from '../made-up-people'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'

// A restored backup brings back accounts that were closed after it was made. This list is how they are closed again.

const database = inject('database')
const owner = connect(database, database.secretKey)

async function closed(id: string) {
  const { data, error } = await owner.from('closed_accounts').select().eq('id', id)
  if (error) throw error
  return data
}

test('an account that a member deletes is noted, with nothing but its id and the time', async () => {
  const member = await signedInMember()
  const { id } = (await member.auth.getUser()).data.user!
  expect(await closed(id)).toEqual([])
  setClock('2027-01-04T06:00:00+01:00')

  await member.rpc('delete_my_account')

  expect(await closed(id)).toEqual([{ id, closed_at: '2027-01-04T05:00:00+00:00' }])
})

test('an account that never finished signing up is noted when it is deleted at Supabase', async () => {
  const { id } = (await (await signedInWithoutDetails()).auth.getUser()).data.user!

  const { error } = await owner.auth.admin.deleteUser(id)

  expect(error).toBeNull()
  expect(await closed(id)).toMatchObject([{ id }])
})

test('members can not read the list', async () => {
  for (const person of [visitor(), await signedInMember()]) {
    expect((await person.from('closed_accounts').select()).error?.code).toBe('42501')
  }
})

test('nobody can clear old lines from the list without the sender key', async () => {
  const { error } = await visitor().rpc('forget_closed_accounts', { sender_key: randomUUID() })
  expect(error?.message).toBe('sender_unknown')
})
