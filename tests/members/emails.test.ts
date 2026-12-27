import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import worker from '../../worker/index'

// Codes are emailed by the program at Cloudflare. Supabase calls it, and it calls Brevo.
// These tests play both of those, and see what comes out.

const key = randomBytes(32)
const settings = {
  SUPABASE_URL: 'https://database.example.com',
  SUPABASE_PUBLISHABLE_KEY: 'made-up',
  VERSION: 'live',
  BREVO_API_KEY: 'made-up-key',
  EMAIL_HOOK_SECRET: `v1,whsec_${key.toString('base64')}`,
}
type Settings = typeof settings & { ALLOWED_EMAILS?: string }

/** Everything that Brevo was asked to send in this test. */
let emails: { headers: Headers; body: any }[]
/** What Brevo answers, one for each time it is asked. After the last, it takes the email. */
let answers: (Response | Error)[]

beforeEach(() => {
  emails = []
  answers = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.brevo.com/v3/smtp/email')
    emails.push({ headers: new Headers(init.headers), body: JSON.parse(String(init.body)) })
    const answer = answers.shift() ?? Response.json({ messageId: 'made-up' }, { status: 201 })
    if (answer instanceof Error) throw answer
    return answer
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/** What Supabase sends when someone asks for a code. Signed as described at https://www.standardwebhooks.com */
function request({ email = 'asta@example.com', kind = 'signup', sentAt = Date.now(), signedWith = key } = {}) {
  const body = JSON.stringify({ user: { email }, email_data: { token: '123456', email_action_type: kind } })
  const [id, timestamp] = [randomUUID(), String(Math.floor(sentAt / 1000))]
  const signature = createHmac('sha256', signedWith).update(`${id}.${timestamp}.${body}`).digest('base64')
  return new Request('https://svendborgturen.example.com/api/send-email', {
    method: 'POST',
    headers: { 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` },
    body,
  })
}

const send = (options: Parameters<typeof request>[0] = {}, changes: Partial<Settings> = {}) =>
  worker.fetch(request(options), { ...settings, ...changes })

const refused = () => Response.json({ code: 'unauthorized', message: 'Key not found' }, { status: 401 })
const unavailable = () => new Response('Try later', { status: 503 })

describe('a code', () => {
  test('is emailed in Danish from our own address, and says why', async () => {
    const answer = await send()

    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({})
    expect(emails).toHaveLength(1)
    const [{ headers, body }] = emails as [(typeof emails)[0]]
    expect(headers.get('api-key')).toBe('made-up-key')
    expect(body).toMatchObject({
      sender: { name: 'Svendborgturen', email: 'hej@svendborgturen.dk' },
      to: [{ email: 'asta@example.com' }],
      subject: 'Din kode til Svendborgturen',
    })
    for (const words of [body.htmlContent, body.textContent]) {
      expect(words).toContain('123456')
      expect(words).toContain('Du får denne e-mail, fordi')
      expect(words).toContain('Har du ikke bedt om en kode')
    }
  })

  test('comes in the same email for a new account, a known one and a forgotten password', async () => {
    for (const kind of ['signup', 'magiclink', 'recovery']) expect((await send({ kind })).status).toBe(200)

    const texts = emails.map(({ body }) => body.htmlContent + body.textContent + body.subject)
    expect(texts).toHaveLength(3)
    expect(new Set(texts).size).toBe(1)
  })

  test('is not sent for changing the email of an account, which the app doesn’t offer', async () => {
    const answer = await send({ kind: 'email_change' })

    expect(await answer.json()).toEqual({ error: { http_code: 403, message: 'email_kind_not_used' } })
    expect(emails).toEqual([])
  })

  test('is tried again when the email service fails, without the person getting two emails', async () => {
    for (const failure of [unavailable(), new Error('No connection')]) {
      emails = []
      answers = [failure]

      expect((await send()).status).toBe(200)

      expect(emails).toHaveLength(2)
      // Brevo drops an email with a key it has just seen.
      const keys = emails.map(({ body }) => body.headers.idempotencyKey)
      expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
      expect(keys[1]).toBe(keys[0])
    }
  })

  test('counts as sent when the email service says that it already has it', async () => {
    answers = [new Error('No answer in time'), Response.json({ code: 'duplicate_request' }, { status: 400 })]

    expect((await send()).status).toBe(200)
  })

  test('that can not be sent gives an error, so that the app can say so and warn the owner', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    answers = [unavailable(), unavailable()]
    expect((await send()).status).toBe(500)

    // Trying again does not help against a wrong key.
    emails = []
    answers = [refused()]
    expect((await send()).status).toBe(500)
    expect(emails).toHaveLength(1)

    expect(log.mock.calls.join()).toContain('401 unauthorized')
    expect(log.mock.calls.join()).not.toMatch(/asta|123456/)
    log.mockRestore()
  })

  test('is only sent when Supabase asks for it', async () => {
    const old = Date.now() - 10 * 60_000
    for (const options of [{ signedWith: randomBytes(32) }, { sentAt: old }]) {
      expect((await send(options)).status).toBe(401)
    }
    const unsigned = new Request('https://svendborgturen.example.com/api/send-email', { method: 'POST', body: '{}' })
    expect((await worker.fetch(unsigned, settings)).status).toBe(401)
    expect(emails).toEqual([])
  })

  test('can not be sent before the owner has added the keys', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await send({}, { BREVO_API_KEY: undefined })).status).toBe(500)
    expect((await send({}, { EMAIL_HOOK_SECRET: undefined })).status).toBe(500)
    expect(emails).toEqual([])
    log.mockRestore()
  })
})

describe('the test version', () => {
  const allowed = { VERSION: 'test', ALLOWED_EMAILS: 'Owner@example.com, helper@example.org' }

  test('emails only the addresses that the owner has allowed', async () => {
    for (const email of ['asta@example.com', 'owner@example.com.example.net', 'xowner@example.com']) {
      const answer = await send({ email }, allowed)
      expect(answer.status).toBe(200)
      expect(await answer.json()).toEqual({ error: { http_code: 403, message: 'test_email_not_allowed' } })
    }
    expect(emails).toEqual([])

    for (const email of ['owner@example.com', 'HELPER@example.org']) expect(await (await send({ email }, allowed)).json()).toEqual({})
    expect(emails).toHaveLength(2)
    expect(emails[0]!.body.sender.name).toBe('SvendborgTest')
  })

  test('takes any ending after a plus, so that the owner can sign up again and again', async () => {
    await send({ email: 'owner+second-try@example.com' }, allowed)

    expect(emails[0]!.body.to).toEqual([{ email: 'owner+second-try@example.com' }])
  })

  test('emails nobody when the owner has allowed nobody, or when it is unclear which version it is', async () => {
    await send({}, { VERSION: 'test' })
    await send({}, { VERSION: undefined })

    expect(emails).toEqual([])
  })
})

test('the program answers nothing else', async () => {
  for (const [method, path] of [['GET', '/api/send-email'], ['POST', '/api/other']]) {
    const answer = await worker.fetch(new Request(`https://svendborgturen.example.com${path}`, { method }), settings)
    expect(answer.status).toBe(404)
  }
})

test('the database on this computer sends the same email', async () => {
  await send()

  const template = readFileSync('supabase/templates/code.html', 'utf8')
  expect(emails[0]!.body.htmlContent).toBe(template.replace('{{ .Token }}', '123456'))
})
