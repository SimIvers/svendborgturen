import { afterEach, beforeEach, describe, expect, inject, test, vi } from 'vitest'
import worker from '../../worker/index'
import { setClock, signedInMember, signedInWithoutDetails, visitor } from './people'

// What members write goes to the public list at GitHub, see docs/feedback.md.

const database = inject('database')
const settings = {
  SUPABASE_URL: database.url,
  SUPABASE_PUBLISHABLE_KEY: database.publicKey,
  VERSION: 'live',
  RELEASE: 'abcdef1234567890',
  FEEDBACK_TOKEN: 'a-made-up-key' as string | undefined,
  SENTRY_DSN: 'https://key@sentry.example.com/1',
}
const android = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'

/** What GitHub was asked to save, and how it answers. */
let issues: { url: string; key: string | null; title: string; body: string; labels: string[] }[]
let warnings: string[]
let gitHubAnswers: () => Response

beforeEach(() => {
  issues = []
  warnings = []
  gitHubAnswers = () => Response.json({ number: 1 }, { status: 201 })
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = String(input)
    if (url.startsWith('https://api.github.com/')) {
      issues.push({ url, key: new Headers(init.headers).get('authorization'), ...JSON.parse(init.body as string) })
      return gitHubAnswers()
    }
    if (url.startsWith('https://sentry.example.com/')) {
      warnings.push(String(init.body))
      return new Response('{}')
    }
    return realFetch(input, init)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

type Person = Awaited<ReturnType<typeof signedInMember>>

async function send(person: Person | undefined, feedback: unknown, changes: Partial<typeof settings> = {}) {
  const session = (await person?.auth.getSession())?.data.session
  const answer = await worker.fetch(
    new Request('https://svendborgturen.example.com/api/feedback', {
      method: 'POST',
      headers: { 'user-agent': android, ...(session && { authorization: `Bearer ${session.access_token}` }) },
      body: typeof feedback === 'string' ? feedback : JSON.stringify(feedback),
    }),
    { ...settings, ...changes },
  )
  return { status: answer.status, message: answer.ok ? undefined : (await answer.json()).message }
}
const bug = { kind: 'bug', words: 'Kalenderen lukker ikke.' }

test('a bug becomes an issue, without anything about who sent it', async () => {
  const member = await signedInMember('Asta Opdigtet')
  expect(await send(member, bug)).toEqual({ status: 204 })

  expect(issues).toHaveLength(1)
  const [issue] = issues
  expect(issue).toMatchObject({
    url: 'https://api.github.com/repos/SimIvers/svendborgturen/issues',
    key: 'Bearer a-made-up-key',
    title: 'Fejl: Kalenderen lukker ikke.',
    labels: ['bug', 'needs-triage'],
  })
  expect(issue!.body).toContain('Kalenderen lukker ikke.')
  expect(issue!.body).toContain('Android')
  expect(issue!.body).toContain('live')
  expect(issue!.body).toContain('abcdef1')

  const { user } = (await member.auth.getSession()).data.session!
  for (const secret of ['Asta', user.id, user.email!]) expect(JSON.stringify(issue)).not.toContain(secret)
})

test('an idea gets its own label, and the test version is easy to tell apart', async () => {
  await send(await signedInMember(), { kind: 'idea', words: 'Vis togtider' }, { VERSION: 'test' })
  expect(issues[0]).toMatchObject({ title: '[Test] Idé: Vis togtider', labels: ['enhancement', 'needs-triage'] })
})

test('what someone writes is shown as plain words, and can not call on people or draw pictures', async () => {
  const words = 'Hej @SimIvers\n```\n![billede](https://example.com/x.png) ' + 'ord '.repeat(60)
  await send(await signedInMember(), { kind: 'idea', words })
  const { title, body } = issues[0]!
  expect(title.length).toBeLessThan(80)
  expect(title).not.toContain('\n')
  // GitHub leaves everything inside a fence alone. It ends only at a line with at least as many marks.
  const [, fence, inside] = /^(`{4,})text\n([^]*)\n\1$/m.exec(body)!
  expect(inside).toContain('Hej @SimIvers')
  expect(inside).not.toContain(fence)
  expect(body.replace(inside!, '')).not.toContain('@')
  // GitHub doesn't wrap lines inside a fence.
  for (const line of inside!.split('\n')) expect(line.length).toBeLessThanOrEqual(80)
})

test('only members can send', async () => {
  expect((await send(undefined, bug)).status).toBe(401)
  expect(await send(await signedInWithoutDetails(), bug)).toEqual({ status: 400, message: 'not_a_member' })
  expect((await visitor().rpc('count_feedback')).error).not.toBeNull()
  expect(issues).toEqual([])
})

test('empty, too long or made-up feedback is refused and does not count', async () => {
  const member = await signedInMember()
  expect(await send(member, { kind: 'bug', words: '  \n ' })).toEqual({ status: 400, message: 'feedback_missing' })
  expect(await send(member, { kind: 'bug', words: 'a'.repeat(1001) })).toEqual({ status: 400, message: 'feedback_too_long' })
  for (const odd of ['not json', 'null', { kind: 'praise', words: 'Fint' }, { kind: 'bug', words: 7 }]) {
    expect((await send(member, odd)).status).toBe(400)
  }
  expect(issues).toEqual([])
  for (let count = 0; count < 5; count++) expect((await send(member, bug)).status).toBe(204)
})

test('a member can send five a day', async () => {
  const [member, other] = [await signedInMember(), await signedInMember()]
  setClock('2027-01-15T12:00:00+01:00')
  const count = async (person: Person) => (await person.rpc('count_feedback')).error?.message
  for (let sent = 0; sent < 5; sent++) expect(await count(member)).toBeUndefined()
  expect(await count(member)).toBe('too_much_feedback')
  expect(await count(other)).toBeUndefined()

  setClock('2027-01-16T00:01:00+01:00')
  expect(await count(member)).toBeUndefined()
})

describe('when GitHub does not take it', () => {
  test('the member is told, and the owner is warned without what they wrote', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    gitHubAnswers = () => Response.json({ message: 'Bad credentials' }, { status: 401 })
    expect(await send(await signedInMember(), bug)).toEqual({ status: 502, message: 'feedback_failed' })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('feedback_failing')
    expect(warnings[0] + JSON.stringify(log.mock.calls)).not.toContain('Kalenderen')
  })

  test('the same goes before the owner has added the key', async () => {
    expect(await send(await signedInMember(), bug, { FEEDBACK_TOKEN: undefined })).toEqual({ status: 502, message: 'feedback_failed' })
    expect(issues).toEqual([])
  })
})
