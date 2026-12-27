import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { address, details, noAddress } from '../made-up-people'
import { codeFor, signedInMember, signedInWithoutDetails, visitor } from './people'

const changed = { name: 'Bo Opdigtet', phone: '87 65 43 21' }

describe('changing the profile', () => {
  test('saves the name and phone number, tidied up as at sign-up', async () => {
    const member = await signedInMember()

    const { error } = await member.rpc('update_my_profile', { name: '  Bo   Opdigtet ', phone: ' +45  87 65 43 21 ' })
    const profile = await member.from('my_profile').select('name, phone')

    expect(error).toBeNull()
    expect(profile.data).toEqual([{ name: 'Bo Opdigtet', phone: '87 65 43 21' }])
  })

  test.each([
    ['no name', { name: '' }, 'name_missing'],
    ['a name that is left out', { name: null }, 'name_missing'],
    ['a name of 101 characters', { name: 'a'.repeat(101) }, 'name_too_long'],
    ['no phone number', { phone: null }, 'phone_invalid'],
    ['a phone number with 7 digits', { phone: '12 34 56 7' }, 'phone_invalid'],
    ['a phone number with 9 digits', { phone: '123456789' }, 'phone_invalid'],
    ['a phone number with letters', { phone: '12345678 hjemme' }, 'phone_invalid'],
  ])('is refused with %s, and nothing is saved', async (_, wrong, reason) => {
    const member = await signedInMember()

    const { error } = await member.rpc('update_my_profile', { ...changed, ...wrong })
    const profile = await member.from('my_profile').select('name, phone')

    expect(error?.message).toBe(reason)
    expect(profile.data).toEqual([{ name: details.name, phone: details.phone }])
  })

  test("doesn't touch another member's profile", async () => {
    const other = await signedInMember()
    const member = await signedInMember()

    await member.rpc('update_my_profile', changed)
    const profile = await other.from('my_profile').select('name, phone')

    expect(profile.data).toEqual([{ name: details.name, phone: details.phone }])
  })

  test('is refused for someone who has not finished signing up', async () => {
    const person = await signedInWithoutDetails()

    const { error } = await person.rpc('update_my_profile', changed)

    expect(error?.message).toBe('not_a_member')
  })

  test('is closed to visitors', async () => {
    const { error } = await visitor().rpc('update_my_profile', changed)

    expect(error?.code).toBe('42501')
  })
})

describe('the address', () => {
  const own = (member: Awaited<ReturnType<typeof signedInMember>>) =>
    member.from('my_profile').select('street, house_number, town').single()

  test('is empty until the member gives one, and is saved in three parts', async () => {
    const member = await signedInMember()
    const before = await own(member)

    const { error } = await member.rpc('update_my_profile', { ...changed, ...address })
    const after = await own(member)

    expect(before.data).toEqual(noAddress)
    expect(error).toBeNull()
    expect(after.data).toEqual(address)
  })

  test.each([
    { street: 'Bergmannsvej', house_number: '4B', town: 'Thurø, 5700 Svendborg' },
    { street: '10. Februar Vej', house_number: '103', town: '5762 Vester Skerninge' },
  ])('can be $street $house_number, $town', async (official) => {
    const member = await signedInMember()

    const { error } = await member.rpc('update_my_profile', { ...changed, ...official })

    expect(error).toBeNull()
    expect((await own(member)).data).toEqual(official)
  })

  test('can be removed again', async () => {
    const member = await signedInMember()
    await member.rpc('update_my_profile', { ...changed, ...address })

    const { error } = await member.rpc('update_my_profile', { ...changed, ...noAddress })

    expect(error).toBeNull()
    expect((await own(member)).data).toEqual(noAddress)
  })

  test.each([
    ['no street', { street: null }],
    ['an empty street', { street: ' ' }],
    ['a street of 101 characters', { street: 'a'.repeat(101) }],
    ['no house number', { house_number: null }],
    ['a house number without a number', { house_number: 'B' }],
    ['no town', { town: null }],
    ['a town without a postcode', { town: 'Svendborg' }],
    ['a town of 101 characters', { town: `5700 ${'a'.repeat(96)}` }],
  ])('is refused with %s, and nothing is saved', async (_, wrong) => {
    const member = await signedInMember()

    const { error } = await member.rpc('update_my_profile', { ...changed, ...address, ...wrong })
    const profile = await member.from('my_profile').select('name, phone, street, house_number, town').single()

    expect(error?.message).toBe('address_invalid')
    expect(profile.data).toEqual({ name: details.name, phone: details.phone, ...noAddress })
  })

  // Someone may still have the previous version open, and we may go back to it.
  test('is kept when the previous version of the app changes the profile', async () => {
    const member = await signedInMember()
    await member.rpc('update_my_profile', { ...changed, ...address })

    const { error } = await member.rpc('update_my_profile', { name: 'Bo Nyt Navn', phone: changed.phone })

    expect(error).toBeNull()
    expect((await own(member)).data).toEqual(address)
  })

  test('is closed to visitors', async () => {
    const { error } = await visitor().rpc('update_my_profile', { ...changed, ...address })

    expect(error?.code).toBe('42501')
  })
})

describe('changing the password', () => {
  test('requires the current one', async () => {
    const member = await signedInMember()
    const password = randomUUID()

    const without = await member.auth.updateUser({ password })
    const wrong = await member.auth.updateUser({ password, current_password: 'ikke-den-rigtige' })

    expect(without.error?.code).toBe('current_password_required')
    expect(wrong.error?.code).toBe('current_password_invalid')
  })

  test('ends the sign-in on other phones and computers', async () => {
    const member = await signedInMember()
    const { email } = (await member.auth.getUser()).data.user!
    // Signs in on another phone with a code, which also allows a new password without the current one.
    const otherPhone = visitor()
    await otherPhone.auth.signInWithOtp({ email: email! })
    await otherPhone.auth.verifyOtp({ email: email!, token: await codeFor(email!), type: 'email' })

    const { error } = await otherPhone.auth.updateUser({ password: randomUUID() })
    const refreshed = await member.auth.refreshSession()

    expect(error).toBeNull()
    expect(refreshed.data.session).toBeNull()
  })
})
