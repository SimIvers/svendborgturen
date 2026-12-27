import { useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { CodeField, EmailForm, NewCodeButton, tidyCode } from './CodeForms'
import { signInWithCode } from './emailCodes'
import { Form, PasswordField } from './Form'
import { problemWithPassword } from './passwords'
import { problemFrom } from './problems'
import { createTemporaryClient, supabase } from './supabase'
import { isTestVersion } from './testVersion'
import { text } from './text'

export function ForgottenPassword() {
  return (
    <EmailForm
      back="/log-ind"
      title={text.forgottenPassword.title}
      intro={text.forgottenPassword.intro}
      next="/glemt-adgangskode/kode"
    />
  )
}

export function ResetPassword() {
  const { email } = (useLocation().state ?? {}) as { email?: string }
  const [attempt, setAttempt] = useState(0)
  // The code works only once. This keeps the sign-in it gave, in case something fails after it.
  const confirmed = useRef<ReturnType<typeof createTemporaryClient>>(undefined)
  if (!email) return <Navigate to="/glemt-adgangskode" replace />

  return (
    <Form
      back="/glemt-adgangskode"
      title={text.forgottenPassword.reset.title}
      intro={text.code.sentTo(email)}
      submitLabel={text.forgottenPassword.reset.submit}
      extra={<NewCodeButton key={attempt} email={email} />}
      onSubmit={async ({ code, password = '' }) => {
        setAttempt(attempt + 1)
        if (isTestVersion) return { form: 'test_no_reset' }
        // The password comes first, so that one we refuse doesn't use up the code.
        const problem = await problemWithPassword(password)
        const token = tidyCode(code)
        if (problem || !token) return { password: problem, code: token ? undefined : 'otp_expired' }

        if (!confirmed.current) {
          // Kept apart from the app's own sign-in, so that the app doesn't open before the password is saved.
          const temporary = createTemporaryClient()
          const refused = await signInWithCode(email, token, temporary)
          if (refused) return { code: refused }
          confirmed.current = temporary
        }
        const saved = await confirmed.current.auth.updateUser({ password })
        // Someone who remembered their password after all is let in too.
        if (saved.error && saved.error.code !== 'same_password') {
          const reason = problemFrom(saved.error)
          // Without a connection they can press again. Otherwise that sign-in is no use, and they need a new code.
          if (reason !== 'no_connection') confirmed.current = undefined
          return { form: reason }
        }

        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) return { form: problemFrom(error) }
      }}
    >
      {isTestVersion && <p className="note">{text.testVersion.noReset}</p>}
      <CodeField />
      <PasswordField
        name="password"
        label={text.newPassword}
        help={text.passwordHelp}
        autoComplete="new-password"
      />
    </Form>
  )
}
