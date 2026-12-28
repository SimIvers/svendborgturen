import { Link } from 'react-router'
import { Field, Form, PasswordField } from './Form'
import { humanCheck } from './humanCheck'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { text } from './text'

export function SignIn() {
  return (
    <Form
      title={text.signIn}
      back="/"
      submitLabel={text.signIn}
      extra={
        <Link to="/glemt-adgangskode" className="text-button">
          {text.forgotPassword}
        </Link>
      }
      onSubmit={async ({ email = '', password = '' }) => {
        // An empty field can't be right either, and gets the same answer.
        if (!email.trim() || !password) return { form: 'invalid_credentials' }
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: await humanCheck(),
        })
        if (error) return { form: problemFrom(error) }
      }}
    >
      <Field name="email" label={text.email} type="email" autoComplete="username" />
      <PasswordField name="password" label={text.password} autoComplete="current-password" />
    </Form>
  )
}
