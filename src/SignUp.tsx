import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { AddressField } from './AddressField'
import { CodeField, EmailForm, NewCodeButton, tidyCode } from './CodeForms'
import { pickedAddress, problemsWithDetails, refusedDetails } from './details'
import { signInWithCode } from './emailCodes'
import { Checkbox, Field, Form, PasswordField } from './Form'
import { problemWithPassword } from './passwords'
import { PrivacyLink } from './Privacy'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { isTestVersion, madeUpEmail } from './testVersion'
import { text } from './text'

export function EmailStep() {
  const [suggestion] = useState(() => (isTestVersion ? madeUpEmail() : undefined))
  return (
    <EmailForm
      step={1}
      back="/"
      title={text.signUp.email.title}
      intro={text.signUp.email.intro}
      help={text.signUp.email.help}
      suggestion={suggestion}
      next="/opret-profil/kode"
      extra={<PrivacyLink from="/opret-profil" />}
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
        const problem = await signInWithCode(email, token)
        if (problem) return { code: problem }
      }}
      extra={<NewCodeButton key={attempt} email={email} />}
    >
      {isTestVersion && <p className="note">{text.testVersion.code}</p>}
      <CodeField />
    </Form>
  )
}

/** Only the test version gives people a password before they choose one. See emailCodes.ts. */
const temporaryPassword = (session: Session | null) =>
  session?.user.user_metadata.temporary_password as string | undefined

/** Someone who signed in with a password must have chosen one already. Someone who used a code may not have. */
async function hasChosenPassword() {
  const { session } = (await supabase.auth.getSession()).data
  if (!session || temporaryPassword(session)) return false
  // The sign-in itself says how it was made. Reading it here needs no connection.
  const content = session.access_token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')
  const { amr = [] } = JSON.parse(atob(content)) as { amr?: { method: string }[] }
  return amr.some(({ method }) => method === 'password')
}

/** The steps after the email is confirmed. Someone who stopped halfway starts here when they return. */
export function FinishSignUp({ onDone }: { onDone: () => Promise<void> }) {
  // undefined until we know.
  const [hasPassword, setHasPassword] = useState<boolean>()

  useEffect(() => {
    hasChosenPassword().then(setHasPassword)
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
        // First, because signing out waits for the server, and by then the person may have moved on.
        navigate('/opret-profil')
        await supabase.auth.signOut({ scope: 'local' })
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
        const temporary = temporaryPassword((await supabase.auth.getSession()).data.session)
        const { error } = await supabase.auth.updateUser({
          password,
          ...(temporary && { current_password: temporary, data: { temporary_password: null } }),
        })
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
  const navigate = useNavigate()
  return (
    <Form
      step={4}
      title={text.signUp.details.title}
      submitLabel={text.signUp.details.submit}
      extra={<OtherEmail />}
      onSubmit={async (values) => {
        const problems = problemsWithDetails(values)
        if (!values.adult) problems.adult = 'not_adult'
        if (Object.keys(problems).length) return problems

        const { name, phone } = values
        const { error, status } = await supabase.rpc('complete_sign_up', {
          name,
          phone,
          is_adult: true,
          ...pickedAddress(values),
        })
        // They may have finished on another phone, or the answer to the first try got lost.
        if (error && error.message !== 'already_a_member') return refusedDetails({ ...error, status })
        navigate('/notifikationer', { replace: true, state: { isSigningUp: true } })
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
      <AddressField label={text.address.optional} help={text.address.help} />
      <Checkbox name="adult" label={text.signUp.details.adult} />
    </Form>
  )
}
