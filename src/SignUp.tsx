import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { Checkbox, Field, Form, PasswordField, ProblemText, type Problems } from './Form'
import { sendCode, signInWithCode } from './emailCodes'
import { problemWithPassword } from './passwords'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { isTestVersion, madeUpEmail } from './testVersion'
import { text, type Problem } from './text'

export function EmailStep() {
  const navigate = useNavigate()
  const [suggestion] = useState(() => (isTestVersion ? madeUpEmail() : undefined))
  return (
    <Form
      step={1}
      back="/"
      title={text.signUp.email.title}
      intro={text.signUp.email.intro}
      submitLabel={text.signUp.email.submit}
      onSubmit={async (values) => {
        const email = values.email!.trim()
        if (!/^\S+@\S+\.\S+$/.test(email)) return { email: 'email_address_invalid' }
        const problem = await sendCode(email)
        if (problem) return { email: problem }
        // The email goes with the address, so it survives if the phone reloads the page
        // while the person is reading their email.
        navigate('/opret-profil/kode', { state: { email } })
      }}
    >
      <Field
        name="email"
        label={text.email}
        help={text.signUp.email.help}
        type="email"
        autoComplete="email"
        defaultValue={suggestion}
      />
    </Form>
  )
}

export function CodeStep() {
  const { email } = (useLocation().state ?? {}) as { email?: string }
  const [newCode, setNewCode] = useState<'sending' | 'sent' | Problem>()
  if (!email) return <Navigate to="/opret-profil" replace />

  return (
    <Form
      step={2}
      back="/opret-profil"
      title={text.signUp.code.title}
      intro={text.signUp.code.intro(email)}
      submitLabel={text.continue}
      onSubmit={async ({ code = '' }) => {
        setNewCode(undefined)
        const token = code.replace(/\s/g, '')
        if (!token) return { code: 'otp_expired' }
        const problem = await signInWithCode(email, token)
        if (problem) return { code: problem }
      }}
      extra={
        <>
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              if (newCode === 'sending') return
              setNewCode('sending')
              setNewCode((await sendCode(email)) ?? 'sent')
            }}
          >
            {text.signUp.code.again}
          </button>
          <p role="status" className="help">
            {newCode === 'sent' && text.signUp.code.sentAgain}
          </p>
          {newCode && newCode !== 'sending' && newCode !== 'sent' && <ProblemText problem={newCode} />}
        </>
      }
    >
      {isTestVersion && <p className="note">{text.testVersion.code}</p>}
      <Field
        name="code"
        label={text.signUp.code.label}
        help={text.signUp.code.help}
        inputMode="numeric"
        autoComplete="one-time-code"
      />
    </Form>
  )
}

/** The steps after the email is confirmed. Someone who stopped halfway starts here when they return. */
export function FinishSignUp({ onDone }: { onDone: () => Promise<void> }) {
  const [hasPassword, setHasPassword] = useState(false)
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
        help={text.signUp.password.help}
        autoComplete="new-password"
      />
    </Form>
  )
}

const fieldOf: Partial<Record<Problem, string>> = {
  name_missing: 'name',
  name_too_long: 'name',
  phone_invalid: 'phone',
  not_adult: 'adult',
}

function DetailsStep({ onDone }: { onDone: () => Promise<void> }) {
  return (
    <Form
      step={4}
      title={text.signUp.details.title}
      submitLabel={text.signUp.details.submit}
      extra={<OtherEmail />}
      onSubmit={async ({ name = '', phone = '', adult }) => {
        // The database checks this too. Here we can show everything that is missing at once.
        const missing: Problems = {}
        if (!name.trim()) missing.name = 'name_missing'
        if (phone.replace(/\D/g, '').length < 8) missing.phone = 'phone_invalid'
        if (!adult) missing.adult = 'not_adult'
        if (Object.keys(missing).length) return missing

        const { error, status } = await supabase.rpc('complete_sign_up', { name, phone, is_adult: true })
        // They may have finished on another phone, or the answer to the first try got lost.
        if (error && error.message !== 'already_a_member') {
          const problem = problemFrom({ ...error, status })
          return { [fieldOf[problem] ?? 'form']: problem }
        }
        await onDone()
      }}
    >
      <Field name="name" label={text.signUp.details.name} help={text.signUp.details.nameHelp} autoComplete="name" />
      <Field
        name="phone"
        label={text.signUp.details.phone}
        help={text.signUp.details.phoneHelp}
        type="tel"
        autoComplete="tel"
      />
      <Checkbox name="adult" label={text.signUp.details.adult} />
    </Form>
  )
}
