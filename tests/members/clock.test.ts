import { expect, test } from 'vitest'
import { setClock, signedInMember, visitor } from './people'

test('a member gets the time that the rules use', async () => {
  const member = await signedInMember()

  const { data, error } = await member.rpc('app_now')

  expect(error).toBeNull()
  expect(Math.abs(Date.parse(data) - Date.now())).toBeLessThan(60_000)
})

test('a test can set the clock', async () => {
  const member = await signedInMember()

  setClock('2027-03-28T01:59:00+01:00')
  const beforeSummerTime = await member.rpc('app_now')
  setClock('2027-03-28T03:00:00+02:00')
  const afterSummerTime = await member.rpc('app_now')

  expect(new Date(beforeSummerTime.data).toISOString()).toBe('2027-03-28T00:59:00.000Z')
  expect(new Date(afterSummerTime.data).toISOString()).toBe('2027-03-28T01:00:00.000Z')
})

test('a visitor who has not signed in gets nothing', async () => {
  const { data, error } = await visitor().rpc('app_now')

  expect(data).toBeNull()
  expect(error?.code).toBe('42501')
})
