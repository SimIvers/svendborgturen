import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Field, Form, ProblemText } from './Form'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { text, type Problem } from './text'

/**
 * Signing up and resetting a password send the same email. Everyone gets it, with or without an account,
 * so nobody can use the app to find out who is a member.
 */
const sendCode = (email: string) => supabase.auth.signInWithOtp({ email })

interface EmailFormProps {
  step?: number
  back: string
  title: string
  intro: string
  help?: string
  /** The address of the screen where the code is typed. */
  next: string
}

/** Asks for an email, sends a code to it and goes on to the next screen. */
export function EmailForm({ help, next, ...screen }: EmailFormProps) {
  const navigate = useNavigate()
  return (
    <Form
      {...screen}
      submitLabel={text.code.send}
      onSubmit={async (values) => {
        const email = values.email!.trim()
        if (!/^\S+@\S+\.\S+$/.test(email)) return { email: 'email_address_invalid' }
        const { error } = await sendCode(email)
        if (error) return { email: problemFrom(error) }
        // The email goes with the address, so it survives if the phone reloads the page
        // while the person is reading their email.
        navigate(next, { state: { email } })
      }}
    >
      <Field name="email" label={text.email} help={help} type="email" autoComplete="email" />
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
          const { error } = await sendCode(email)
          setState(error ? problemFrom(error) : 'sent')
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
