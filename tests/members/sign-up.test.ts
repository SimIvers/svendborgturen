import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import { describe, expect, test } from 'vitest'
import { madeUpEmail } from '../emails'
import { address, details, noAddress } from '../made-up-people'
import { codeFor, signedInMember, signedInWithoutDetails, visitor } from './people'

/** Longer than supabase/config.jsonc makes people wait between two emails. */
const untilNextEmail = () => pause(2100)

describe('the emailed code', () => {
  test('signs up someone new, who can then choose a password and sign in with it', async () => {
    const login = { email: madeUpEmail(), password: randomUUID() }
    const person = visitor()
    await person.auth.signInWithOtp({ email: login.email })

    const signedUp = await person.auth.verifyOtp({
      email: login.email,
      token: await codeFor(login.email),
      type: 'email',
    })
    const chosen = await person.auth.updateUser({ password: login.password })
    const signedIn = await visitor().auth.signInWithPassword(login)

    expect([signedUp.error, chosen.error, signedIn.error]).toEqual([null, null, null])
  })

  test('is refused when it is wrong', async () => {
    const email = madeUpEmail()
    await visitor().auth.signInWithOtp({ email })
    const wrong = (await codeFor(email)) === '123456' ? '654321' : '123456'

    const { data, error } = await visitor().auth.verifyOtp({ email, token: wrong, type: 'email' })

    expect(data.session).toBeNull()
    expect(error?.code).toBe('otp_expired')
  })

  test('can be sent again, and then only the newest works', async () => {
    const email = madeUpEmail()
    const person = visitor()
    await person.auth.signInWithOtp({ email })
    const first = await codeFor(email)
    await untilNextEmail()
    await person.auth.signInWithOtp({ email })
    const second = await codeFor(email, 2)

    const withFirst = await person.auth.verifyOtp({ email, token: first, type: 'email' })
    const withSecond = await person.auth.verifyOtp({ email, token: second, type: 'email' })

    expect(withFirst.error?.code).toBe('otp_expired')
    expect(withSecond.error).toBeNull()
  })

  test('is not sent twice in quick succession', async () => {
    const email = madeUpEmail()
    await visitor().auth.signInWithOtp({ email })

    const { error } = await visitor().auth.signInWithOtp({ email })

    expect(error?.code).toBe('over_email_send_rate_limit')
  })
})

describe('one account per email', () => {
  test('signing up again with the same email leads to the same account', async () => {
    const email = madeUpEmail()
    const first = visitor()
    await first.auth.signInWithOtp({ email })
    const before = await first.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })
    await untilNextEmail()

    const again = visitor()
    await again.auth.signInWithOtp({ email: email.toUpperCase() })
    const after = await again.auth.verifyOtp({ email, token: await codeFor(email, 2), type: 'email' })

    expect(after.data.user?.id).toBeTruthy()
    expect(after.data.user?.id).toBe(before.data.user?.id)
  })

  test("a stranger can't prepare an account with someone else's email and their own password", async () => {
    const email = madeUpEmail()
    const strangersPassword = randomUUID()
    const stranger = await visitor().auth.signUp({ email, password: strangersPassword })
    await untilNextEmail()
    const owner = visitor()
    await owner.auth.signInWithOtp({ email })
    const confirmed = await owner.auth.verifyOtp({ email, token: await codeFor(email, 2), type: 'email' })

    const { error } = await visitor().auth.signInWithPassword({ email, password: strangersPassword })

    expect(stranger.data.session).toBeNull()
    expect(confirmed.error).toBeNull()
    expect(error?.code).toBe('invalid_credentials')
  })

  test("a stranger isn't told whether an email has an account", async () => {
    const member = await signedInMember()
    const { data } = await member.auth.getUser()

    const { error } = await visitor().auth.signUp({ email: data.user!.email!, password: randomUUID() })

    expect(error).toBeNull()
  })
})

test('a password needs at least 8 characters', async () => {
  const email = madeUpEmail()
  const person = visitor()
  await person.auth.signInWithOtp({ email })
  await person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })

  const seven = await person.auth.updateUser({ password: 'k7-Fjor' })
  const eight = await person.auth.updateUser({ password: 'k7-Fjord' })

  expect(seven.error?.code).toBe('weak_password')
  expect(eight.error).toBeNull()
})

describe('the details', () => {
  test('complete the sign-up, and the member can read them', async () => {
    const person = await signedInWithoutDetails()
    const before = await person.from('my_profile').select('name, phone, street, house_number, town')

    const { error } = await person.rpc('complete_sign_up', {
      name: '  Asta   Prøvesen ',
      phone: ' +45 12 34 56 78 ',
      is_adult: true,
    })
    const after = await person.from('my_profile').select('name, phone')

    expect(before.data).toEqual([])
    expect(error).toBeNull()
    expect(after.data).toEqual([{ name: 'Asta Prøvesen', phone: '12 34 56 78' }])
  })

  test.each(['12345678', '12.34.56.78', '(+45) 12-34-56-78', '0045 12345678'])(
    'accept the phone number %s, and save its 8 digits in pairs',
    async (phone) => {
      const person = await signedInWithoutDetails()

      const { error } = await person.rpc('complete_sign_up', { ...details, phone })
      const profile = await person.from('my_profile').select('phone')

      expect(error).toBeNull()
      expect(profile.data).toEqual([{ phone: '12 34 56 78' }])
    },
  )

  test.each([
    ['no name', { name: '' }, 'name_missing'],
    ['a name of only spaces', { name: ' \t\u00a0 ' }, 'name_missing'],
    ['a name that is left out', { name: null }, 'name_missing'],
    ['a name of 101 characters', { name: 'a'.repeat(101) }, 'name_too_long'],
    ['no phone number', { phone: null }, 'phone_invalid'],
    ['a phone number with 7 digits', { phone: '12 34 56 7' }, 'phone_invalid'],
    ['a phone number with letters', { phone: '12345678 hjemme' }, 'phone_invalid'],
    ['a phone number with 9 digits', { phone: '123456789' }, 'phone_invalid'],
    ['a foreign phone number', { phone: '+46 12 34 56 78' }, 'phone_invalid'],
    ['a plus sign without a country', { phone: '+12345678' }, 'phone_invalid'],
    ['no confirmation of being 18 or older', { is_adult: false }, 'not_adult'],
    ['the confirmation left out', { is_adult: null }, 'not_adult'],
  ])('are refused with %s', async (_, wrong, reason) => {
    const person = await signedInWithoutDetails()

    const { error } = await person.rpc('complete_sign_up', { ...details, ...wrong })
    const profile = await person.from('my_profile').select('name, phone, street, house_number, town')

    expect(error?.message).toBe(reason)
    expect(profile.data).toEqual([])
  })

  test.each([
    ['with an address', address],
    ['without an address', noAddress],
  ])('can be given %s', async (_, given) => {
    const person = await signedInWithoutDetails()

    const { error } = await person.rpc('complete_sign_up', { ...details, ...given })
    const profile = await person.from('my_profile').select('name, phone, street, house_number, town')

    expect(error).toBeNull()
    expect(profile.data).toEqual([{ name: details.name, phone: details.phone, ...given }])
  })

  test('are refused with half an address, and the sign-up is not completed', async () => {
    const person = await signedInWithoutDetails()

    const { error } = await person.rpc('complete_sign_up', { ...details, ...address, town: null })
    const profile = await person.from('my_profile').select('name, phone, street, house_number, town')

    expect(error?.message).toBe('address_invalid')
    expect(profile.data).toEqual([])
  })

  test('can be given only once', async () => {
    const member = await signedInMember()

    const { error } = await member.rpc('complete_sign_up', { ...details, name: 'En Anden' })
    const profile = await member.from('my_profile').select('name')

    expect(error?.message).toBe('already_a_member')
    expect(profile.data).toEqual([{ name: details.name }])
  })
})

describe('who can read a profile', () => {
  test('a visitor can read nothing and sign up nobody', async () => {
    await signedInMember()

    const refused = [
      await visitor().from('my_profile').select('name, phone, street, house_number, town'),
      await visitor().from('members').select(),
      await visitor().rpc('complete_sign_up', details),
      await visitor().rpc('complete_sign_up', { ...details, ...address }),
    ]

    expect(refused.map(({ data, error }) => [data, error?.code])).toEqual([
      [null, '42501'],
      [null, '42501'],
      [null, '42501'],
      [null, '42501'],
    ])
  })

  test("a member sees only their own profile, never another member's", async () => {
    await signedInMember()
    const member = await signedInMember()

    const own = await member.from('my_profile').select('name, phone, street, house_number, town')
    const everyone = await member.from('members').select()

    expect(own.data).toHaveLength(1)
    expect(everyone.data).toBeNull()
    expect(everyone.error?.code).toBe('42501')
  })

  test("a member can't write to a profile without the operation", async () => {
    const member = await signedInMember()

    const refused = [
      await member.from('members').update({ phone: '1' }).not('id', 'is', null),
      await member.from('members').delete().not('id', 'is', null),
      await member.from('my_profile').update({ phone: '1' }).not('name', 'is', null),
      await member.from('my_profile').delete().not('name', 'is', null),
    ]

    expect(refused.map(({ error }) => error?.code)).toEqual(['42501', '42501', '42501', '42501'])
  })
})
