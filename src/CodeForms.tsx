import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { sendCode } from './emailCodes'
import { Field, Form, ProblemText } from './Form'
import { text, type Problem } from './text'

interface EmailFormProps {
  step?: number
  back: string
  title: string
  intro: string
  help?: string
  /** Filled in from the start. */
  suggestion?: string
  /** The address of the screen where the code is typed. */
  next: string
  /** Shown below the button. */
  extra?: ReactNode
}

/** Asks for an email, sends a code to it and goes on to the next screen. */
export function EmailForm({ help, suggestion, next, ...screen }: EmailFormProps) {
  const navigate = useNavigate()
  return (
    <Form
      {...screen}
      submitLabel={text.code.send}
      onSubmit={async (values) => {
        const email = values.email!.trim()
        if (!/^\S+@\S+\.\S+$/.test(email)) return { email: 'email_address_invalid' }
        const problem = await sendCode(email)
        if (problem) return { email: problem }
        // The email goes with the address, so it survives if the phone reloads the page
        // while the person is reading their email.
        navigate(next, { state: { email } })
      }}
    >
      <Field
        name="email"
        label={text.email}
        help={help}
        type="email"
        autoComplete="email"
        defaultValue={suggestion}
      />
    </Form>
  )
}

export function CodeField() {
  return (
    <Field
      name="code"
      label={text.code.label}
      help={text.code.help}
      inputMode="numeric"
      autoComplete="one-time-code"
    />
  )
}

/** The code as it was sent, without the spaces people type. */
export const tidyCode = (code = '') => code.replace(/\s/g, '')

/** Sends another code. Give it a new `key` to clear its message. */
export function NewCodeButton({ email }: { email: string }) {
  const [state, setState] = useState<'sending' | 'sent' | Problem>()
  return (
    <>
      <button
        type="button"
        className="text-button"
        onClick={async () => {
          if (state === 'sending') return
          setState('sending')
          setState((await sendCode(email)) ?? 'sent')
        }}
      >
        {text.code.again}
      </button>
      <p role="status" className="help">
        {state === 'sent' && text.code.sentAgain}
      </p>
      {state && state !== 'sending' && state !== 'sent' && <ProblemText problem={state} />}
    </>
  )
}
