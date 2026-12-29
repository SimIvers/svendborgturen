import { useState } from 'react'
import { useNavigate } from 'react-router'
import { feedbackKinds, longestFeedback, type FeedbackKind } from './feedback'
import { Form, TextArea } from './Form'
import { longestWait, problemFrom } from './problems'
import { supabase } from './supabase'
import { text } from './text'

const page = '/min-profil'
export const feedbackPage = `${page}/fejl-og-ideer`

/** A bug or an idea. Our program at Cloudflare puts it on the public list at GitHub, see docs/feedback.md. */
export function SendFeedback() {
  const navigate = useNavigate()
  const [kind, setKind] = useState<FeedbackKind>('bug')
  const { words, help } = text.feedback.kinds[kind]
  return (
    <Form
      back={page}
      title={text.feedback.title}
      submitLabel={text.feedback.submit}
      extra={
        <p className="help">
          {text.feedback.private} <a href={`mailto:${text.contactEmail}`}>{text.contactEmail}</a>.
        </p>
      }
      onSubmit={async ({ words = '' }) => {
        if (!words.trim()) return { words: 'feedback_missing' }
        const problem = await send(kind, words)
        if (problem) return { form: problem }
        navigate(page, { state: { saved: text.feedback.sent } })
      }}
    >
      <div role="note" className="note">
        <p>{text.feedback.public}</p>
        <p>
          <strong>{text.feedback.leaveOut}</strong>
        </p>
      </div>
      <fieldset className="direction">
        <legend className="visually-hidden">{text.feedback.kind}</legend>
        {feedbackKinds.map((name) => (
          <label key={name}>
            <input type="radio" name="kind" value={name} checked={name === kind} onChange={() => setKind(name)} />
            {text.feedback.kinds[name].name}
          </label>
        ))}
      </fieldset>
      <TextArea name="words" label={words} help={help} rows={5} maxLength={longestFeedback} />
    </Form>
  )
}

/** Returns the problem, if there is one. */
async function send(kind: FeedbackKind, words: string) {
  const { data } = await supabase.auth.getSession()
  let answer: Response
  try {
    answer = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify({ kind, words }),
      signal: AbortSignal.timeout(longestWait),
    })
  } catch {
    return problemFrom({ message: '', status: 0 })
  }
  if (answer.ok) return
  const { message = '' } = await answer.json().catch(() => ({}))
  return problemFrom({ message, status: answer.status })
}
