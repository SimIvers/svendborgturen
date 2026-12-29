// Emails go through Brevo, and only from here. See docs/emails.md.
import { dayName } from '../src/time'
import { callDatabase, type Settings } from './database'
import { accountWarning, codeEmail, newMembersEmail, type Email } from './emailTexts'

const brevo = 'https://api.brevo.com/v3'
/** Replies come to the owner. Brevo only takes emails from an address at a domain that it knows is ours. */
const ourAddress = 'hej@svendborgturen.dk'

/** An email did not get through to Brevo. The message has no address in it, because it ends up in a log. */
export class NotEmailed extends Error {}

/** What the app shows when an email is refused on purpose. The message is a name that src/text.ts can explain. */
const refuse = (message: string) => Response.json({ error: { http_code: 403, message } })

/**
 * Emails a code. Supabase calls this when someone signs up or has forgotten their password, and waits at most
 * five seconds. It calls that a "Send Email hook".
 */
export async function sendCodeEmail(request: Request, settings: Settings): Promise<Response> {
  try {
    if (!settings.EMAIL_HOOK_SECRET || !settings.BREVO_API_KEY) throw new NotEmailed('The keys for emails are missing')
    const body = await request.text()
    if (!(await isFromSupabase(request.headers, body, settings.EMAIL_HOOK_SECRET))) return new Response(null, { status: 401 })

    const { user, email_data } = JSON.parse(body) as {
      user: { email: string }
      email_data: { token: string; email_action_type: string }
    }
    // The same email for all three, so that it doesn't tell whether there is an account.
    if (!['signup', 'magiclink', 'recovery'].includes(email_data.email_action_type)) return refuse('email_kind_not_used')
    if (!mayEmail(user.email, settings)) return refuse('test_email_not_allowed')

    await sendEmail(user.email, codeEmail(email_data.token), settings)
    return Response.json({})
  } catch (error) {
    // Other mistakes could have something about the person in them.
    console.error(error instanceof NotEmailed ? error.message : 'A code could not be emailed')
    return new Response(null, { status: 500 })
  }
}

/** How many warnings to send in one night. Cloudflare's free plan allows 50 requests in a run, and the clean-up needs some. */
const mostWarnings = 10

/** Tells people that their unused account is about to be deleted. The 30 days start when Brevo has taken the email. */
export async function warnUnusedAccounts({ SENDER_KEY: sender_key, ...settings }: Settings) {
  if (!sender_key || !settings.BREVO_API_KEY || !settings.APP_ADDRESS) return
  await checkKey(settings.BREVO_API_KEY)

  const accounts: { account_id: string; email: string; open_by: string }[] = await callDatabase(settings, 'accounts_to_email', {
    sender_key,
    most: mostWarnings,
  })
  const allowed = accounts.filter(({ email }) => mayEmail(email, settings))
  const results = await Promise.allSettled(
    allowed.map(({ email, open_by }) => sendEmail(email, accountWarning(dayName(open_by), settings.APP_ADDRESS!), settings)),
  )
  const warned = allowed.filter((_, index) => results[index]!.status === 'fulfilled')
  if (warned.length) {
    await callDatabase(settings, 'accounts_warned', { sender_key, accounts: warned.map(({ account_id }) => account_id) })
  }
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) throw failure.reason
}

/**
 * Tells the owner that someone has finished signing up. The database hands out one email at a time, and not too many
 * a day. An email that doesn't get through comes back after ten minutes.
 */
export async function tellAboutNewMembers({ SENDER_KEY: sender_key, ...settings }: Settings) {
  if (!sender_key || !settings.BREVO_API_KEY) return
  const [news]: { ids: number[]; members: number }[] = await callDatabase(settings, 'new_members_to_tell', { sender_key })
  if (!news) return
  // Also from the test version: this is our own address, and not a stranger's.
  await sendEmail(ourAddress, newMembersEmail(news.ids.length, news.members), settings)
  await callDatabase(settings, 'owner_told', { sender_key, told: news.ids })
}

/**
 * Brevo turns off a key that nobody has used for 90 days, and then no codes would be sent. Asking for something
 * every night prevents that. It also finds out if the key has stopped working before a member does.
 */
async function checkKey(key: string) {
  const problem = await ask(`${brevo}/account`, { headers: { 'api-key': key } }, 10_000)
  if (problem) throw new NotEmailed(`The email service did not take our key: ${problem.reason}`)
}

/** The test version must not write to strangers, so it needs a list of who it may email. */
function mayEmail(email: string, { VERSION, ALLOWED_EMAILS = '' }: Settings) {
  if (VERSION === 'live') return true
  // asta+anything@example.com ends up in the same inbox as asta@example.com.
  const inbox = (address: string) => address.toLowerCase().replace(/\+[^@]*(?=@)/, '')
  return ALLOWED_EMAILS.split(/[\s,;]+/).filter(Boolean).map(inbox).includes(inbox(email))
}

/** Hands an email to Brevo. Tries twice, which fits within the five seconds that Supabase waits. */
async function sendEmail(to: string, { subject, html, plain }: Email, settings: Settings) {
  const request = {
    method: 'POST',
    headers: { 'api-key': settings.BREVO_API_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: settings.VERSION === 'live' ? 'Svendborgturen' : 'SvendborgTest', email: ourAddress },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: plain,
      // Brevo ignores an email with a key that it has just seen, so the second try never gives two emails.
      headers: { idempotencyKey: crypto.randomUUID() },
    }),
  }
  let problem = await ask(`${brevo}/smtp/email`, request)
  if (problem?.mayPass) {
    await new Promise((resolve) => setTimeout(resolve, 300))
    problem = await ask(`${brevo}/smtp/email`, request)
  }
  if (problem) throw new NotEmailed(`The email service did not take an email: ${problem.reason}`)
}

/** Returns nothing if Brevo said yes. Otherwise says why not, and whether it may help to try again. */
async function ask(url: string, request: RequestInit, patience = 2000) {
  try {
    const answer = await fetch(url, { ...request, signal: AbortSignal.timeout(patience) })
    if (answer.ok) {
      await answer.body?.cancel()
      return
    }
    // Only the short name of the problem. The rest of the answer could have the person's address in it.
    const code = /"code"\s*:\s*"([a-z_]{1,40})"/.exec(await answer.text())?.[1]
    if (code === 'duplicate_request') return
    return {
      reason: [answer.status, code].filter(Boolean).join(' '),
      mayPass: answer.status >= 500 || answer.status === 429,
    }
  } catch {
    return { reason: 'no answer', mayPass: true }
  }
}

/** Checks the signature that Supabase puts on every call. The rules are at https://www.standardwebhooks.com */
async function isFromSupabase(headers: Headers, body: string, secret: string) {
  const [id, timestamp, signature] = ['id', 'timestamp', 'signature'].map((name) => headers.get(`webhook-${name}`))
  if (!id || !timestamp || !signature) return false
  // An old call that someone has got hold of can't be sent again.
  if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) < 5 * 60)) return false

  const bytes = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))
  const hmac = { name: 'HMAC', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('raw', bytes(secret.replace(/^v1,whsec_/, '')), hmac, false, ['verify'])
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`)
  // There can be more than one while the secret is being replaced.
  for (const [, value] of signature.matchAll(/v1,([A-Za-z0-9+/]{43}=)/g)) {
    if (await crypto.subtle.verify(hmac, key, bytes(value!), signed)) return true
  }
  return false
}
