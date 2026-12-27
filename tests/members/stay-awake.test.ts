import { expect, inject, test } from 'vitest'
import worker from '../../worker/index'
import { visitor } from './people'

const { url, publicKey } = inject('database')
const daytime = { cron: '17 1,7,13,19 * * *', scheduledTime: Date.parse('2027-01-04T07:17:00Z') }

test('the hosting can use the database without signing in, so that the database is never idle', async () => {
  await expect(worker.scheduled(daytime, { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: publicKey })).resolves.toBeUndefined()
})

test('it counts as failed when the database does not answer as it should', async () => {
  const wrongAddress = `${url}/not-the-database`

  await expect(worker.scheduled(daytime, { SUPABASE_URL: wrongAddress, SUPABASE_PUBLISHABLE_KEY: publicKey })).rejects.toThrow('404')
})

test('a visitor can not see or change what is saved', async () => {
  const table = visitor().from('last_wake')

  expect((await table.select()).error?.code).toBe('42501')
  expect((await table.update({ woken_at: '2000-01-01' }).eq('only_row', true)).error?.code).toBe('42501')
})
