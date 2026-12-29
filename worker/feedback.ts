// Turns what members write in the app into issues at GitHub, so they don't need an account there. See docs/feedback.md.
import { warn, type Reporter } from '../src/errorReports'
import { feedbackKinds, longestFeedback, type FeedbackKind } from '../src/feedback'
import type { Settings } from './database'

const issues = 'https://api.github.com/repos/SimIvers/svendborgturen/issues'

const labels: Record<FeedbackKind, string> = { bug: 'bug', idea: 'enhancement' }
const titles: Record<FeedbackKind, string> = { bug: 'Fejl', idea: 'Idé' }

/** The message is a name that src/text.ts can explain. */
const refuse = (status: number, message: string) => Response.json({ message }, { status })

/** Answers /api/feedback. The issues are public, so NEVER add anything about who sent it. */
export async function passOnFeedback(request: Request, settings: Settings, reporter: Reporter): Promise<Response> {
  const feedback = await readFeedback(request)
  if (typeof feedback === 'string') return refuse(400, feedback)

  const refusal = await countFeedback(request, settings)
  if (refusal) return refusal

  const problem = await addIssue(feedback, request, settings)
  if (!problem) return new Response(null, { status: 204 })
  // Without what they wrote, because this ends up in a log.
  console.error(`GitHub did not take feedback: ${problem}`)
  await warn(reporter, 'feedback_failing')
  return refuse(502, 'feedback_failed')
}

/** Returns the name of the problem if it can't be used. */
async function readFeedback(request: Request) {
  const sent = await request.json().catch(() => undefined)
  const { kind, words } = (sent ?? {}) as { kind?: unknown; words?: unknown }
  const known = feedbackKinds.find((name) => name === kind)
  if (!known || typeof words !== 'string') return 'unknown'
  if (!words.trim()) return 'feedback_missing'
  if (words.length > longestFeedback) return 'feedback_too_long'
  return { kind: known, words: words.trim() }
}

/** Asks the database, as the member, whether they may send more today. Returns the answer to give if they may not. */
async function countFeedback(request: Request, settings: Settings) {
  const authorization = request.headers.get('authorization')
  if (!authorization) return refuse(401, 'unknown')
  try {
    const answer = await fetch(`${settings.SUPABASE_URL}/rest/v1/rpc/count_feedback`, {
      method: 'POST',
      headers: { apikey: settings.SUPABASE_PUBLISHABLE_KEY, authorization, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(5_000),
    })
    if (answer.ok) return
    const { message } = (await answer.json()) as { message?: string }
    return refuse(answer.status, message ?? 'unknown')
  } catch {
    return refuse(502, 'unknown')
  }
}

/** Returns nothing if GitHub took it, and otherwise why not. */
async function addIssue({ kind, words }: { kind: FeedbackKind; words: string }, request: Request, settings: Settings) {
  if (!settings.FEEDBACK_TOKEN) return 'the key is missing'
  const version = settings.VERSION ?? 'unknown'
  const oneLine = words.replace(/\s+/g, ' ')
  const start = oneLine.length > 60 ? `${oneLine.slice(0, 59).trimEnd()}…` : oneLine
  try {
    const answer = await fetch(issues, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${settings.FEEDBACK_TOKEN}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'x-github-api-version': '2022-11-28',
        // GitHub refuses calls without one.
        'user-agent': 'svendborgturen',
      },
      body: JSON.stringify({
        title: `${version === 'live' ? '' : '[Test] '}${titles[kind]}: ${start}`,
        body: [
          'Sendt fra appen af et medlem.',
          asPlainWords(words),
          `Telefon: ${phoneOf(request)} · Version: ${version} ${settings.RELEASE?.slice(0, 7) ?? ''}`.trim(),
        ].join('\n\n'),
        labels: [labels[kind], 'needs-triage'],
      }),
      signal: AbortSignal.timeout(8_000),
    })
    await answer.body?.cancel()
    return answer.ok ? undefined : String(answer.status)
  } catch {
    return 'no answer'
  }
}

/**
 * Inside a fence, GitHub shows words exactly as they are. Otherwise @someone would get an email, and pictures and
 * links would show. The fence has more marks than any in the words, so they can't end it.
 */
function asPlainWords(words: string) {
  const longest = Math.max(3, ...(words.match(/`+/g) ?? []).map((marks) => marks.length))
  const fence = '`'.repeat(longest + 1)
  // GitHub doesn't wrap the lines in there, so we do.
  const wrapped = words.replace(/\r\n?/g, '\n').replace(/(?=.{81})(.{1,80}) |(.{80})(?=.)/g, '$1$2\n')
  return `${fence}text\n${wrapped}\n${fence}`
}

/** Only the kind of phone. The rest of what a browser says about itself could help to recognise someone. */
const phoneOf = (request: Request) =>
  /iPhone|iPad|Android/.exec(request.headers.get('user-agent') ?? '')?.[0] ?? 'ukendt eller computer'
