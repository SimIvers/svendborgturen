import { useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { CodeField, EmailForm, NewCodeButton, tidyCode } from './EmailedCode'
import { Form, PasswordField } from './Form'
import { problemWithPassword } from './passwords'
import { problemFrom } from './problems'
import { createTemporaryClient, supabase } from './supabase'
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
        // The password comes first, so that one we refuse doesn't use up the code.
        const problem = await problemWithPassword(password)
        const token = tidyCode(code)
        if (problem || !token) return { password: problem, code: token ? undefined : 'otp_expired' }

        if (!confirmed.current) {
          // Kept apart from the app's own sign-in, so that the app doesn't open before the password is saved.
          const temporary = createTemporaryClient()
          const { error } = await temporary.auth.verifyOtp({ email, token, type: 'email' })
          if (error) return { code: problemFrom(error) }
          confirmed.current = temporary
        }
        const saved = await confirmed.current.auth.updateUser({ password })
        // Someone who remembered their password after all is let in too.
        if (saved.error && saved.error.code !== 'same_password') return { form: problemFrom(saved.error) }

        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) return { form: problemFrom(error) }
      }}
    >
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
