import { expect, test } from 'vitest'
import { findAddresses } from '../../src/addresses'
import { problemWithPassword } from '../../src/passwords'

// The other tests use made-up answers from these services. This finds out if the real ones begin to answer differently.

test('the address search finds a street, and then a house number', async () => {
  expect(await findAddresses('Møllergade')).toContainEqual({
    label: 'Møllergade, 5700 Svendborg',
    street: 'Møllergade',
    town: '5700 Svendborg',
  })
  expect(await findAddresses('Møllergade 12, 5700 Svendborg')).toContainEqual({
    label: 'Møllergade 12, 5700 Svendborg',
    address: { street: 'Møllergade', house_number: '12', town: '5700 Svendborg' },
  })
})

test('the list of leaked passwords knows a common password, and not a new one', async () => {
  expect(await problemWithPassword('password')).toBe('password_leaked')
  expect(await problemWithPassword(crypto.randomUUID())).toBeUndefined()
})
