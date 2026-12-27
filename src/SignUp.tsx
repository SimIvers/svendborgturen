import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { problemsWithDetails, refusedDetails } from './details'
import { CodeField, EmailForm, NewCodeButton, tidyCode } from './EmailedCode'
import { Checkbox, Field, Form, PasswordField } from './Form'
import { problemWithPassword } from './passwords'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { text } from './text'

export function EmailStep() {
  return (
    <EmailForm
      step={1}
      back="/"
      title={text.signUp.email.title}
      intro={text.signUp.email.intro}
      help={text.signUp.email.help}
      next="/opret-profil/kode"
    />
  )
}

export function CodeStep() {
  const { email } = (useLocation().state ?? {}) as { email?: string }
  const [attempt, setAttempt] = useState(0)
  if (!email) return <Navigate to="/opret-profil" replace />

  return (
    <Form
      step={2}
      back="/opret-profil"
      title={text.signUp.code.title}
      intro={text.signUp.code.intro(email)}
      submitLabel={text.continue}
      onSubmit={async ({ code }) => {
        setAttempt(attempt + 1)
        const token = tidyCode(code)
        if (!token) return { code: 'otp_expired' }
        // This also signs in someone who already has an account. They go straight to the app.
        const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
        if (error) return { code: problemFrom(error) }
      }}
      extra={<NewCodeButton key={attempt} email={email} />}
    >
      <CodeField />
    </Form>
  )
}

/** The steps after the email is confirmed. Someone who stopped halfway starts here when they return. */
export function FinishSignUp({ onDone }: { onDone: () => Promise<void> }) {
  // undefined until we know.
  const [hasPassword, setHasPassword] = useState<boolean>()

  useEffect(() => {
    // Someone who signed in with a password has already chosen one.
    supabase.auth.getClaims().then(({ data }) => {
      setHasPassword(!!data?.claims.amr?.some((way) => (typeof way === 'string' ? way : way.method) === 'password'))
    })
  }, [])

  if (hasPassword === undefined) return
  return hasPassword ? <DetailsStep onDone={onDone} /> : <PasswordStep onDone={() => setHasPassword(true)} />
}

function OtherEmail() {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      className="text-button"
      onClick={async () => {
        await supabase.auth.signOut({ scope: 'local' })
        navigate('/opret-profil')
      }}
    >
      {text.signUp.otherEmail}
    </button>
  )
}

function PasswordStep({ onDone }: { onDone: () => void }) {
  return (
    <Form
      step={3}
      title={text.signUp.password.title}
      intro={text.signUp.password.intro}
      submitLabel={text.continue}
      extra={<OtherEmail />}
      onSubmit={async ({ password = '' }) => {
        const problem = await problemWithPassword(password)
        if (problem) return { password: problem }
        const { error } = await supabase.auth.updateUser({ password })
        // Someone who stopped after this step may choose the same password again.
        if (error && error.code !== 'same_password') return { password: problemFrom(error) }
        onDone()
      }}
    >
      <PasswordField
        name="password"
        label={text.password}
        help={text.passwordHelp}
        autoComplete="new-password"
      />
    </Form>
  )
}

function DetailsStep({ onDone }: { onDone: () => Promise<void> }) {
  return (
    <Form
      step={4}
      title={text.signUp.details.title}
      submitLabel={text.signUp.details.submit}
      extra={<OtherEmail />}
      onSubmit={async ({ name = '', phone = '', adult }) => {
        const problems = problemsWithDetails({ name, phone })
        if (!adult) problems.adult = 'not_adult'
        if (Object.keys(problems).length) return problems

        const { error, status } = await supabase.rpc('complete_sign_up', { name, phone, is_adult: true })
        // They may have finished on another phone, or the answer to the first try got lost.
        if (error && error.message !== 'already_a_member') return refusedDetails({ ...error, status })
        await onDone()
      }}
    >
      <Field name="name" label={text.name} help={text.signUp.details.nameHelp} autoComplete="name" />
      <Field
        name="phone"
        label={text.phone}
        help={text.signUp.details.phoneHelp}
        type="tel"
        autoComplete="tel"
      />
      <Checkbox name="adult" label={text.signUp.details.adult} />
    </Form>
  )
}
