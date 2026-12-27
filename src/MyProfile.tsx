import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AddressField } from './AddressField'
import { addressText, type Address } from './addresses'
import { pickedAddress, problemsWithDetails, refusedDetails, savedAddress } from './details'
import { BackButton, Field, Form, PasswordField, ProblemText } from './Form'
import { ForwardIcon } from './icons'
import { problemWithPassword } from './passwords'
import { problemFrom } from './problems'
import { supabase } from './supabase'
import { text, type Problem } from './text'

const page = '/min-profil'

interface Profile {
  name: string
  phone: string
  email: string
  address?: Address
}

function useProfile() {
  const [profile, setProfile] = useState<Profile>()
  const [problem, setProblem] = useState<Problem>()

  const load = useCallback(async () => {
    setProblem(undefined)
    const [{ data, error, status }, { data: account }] = await Promise.all([
      supabase.from('my_profile').select('name, phone, street, house_number, town').retry(false).single(),
      supabase.auth.getSession(),
    ])
    if (error) setProblem(problemFrom({ ...error, status }))
    else {
      const { name, phone } = data
      setProfile({ name, phone, email: account.session?.user.email ?? '', address: savedAddress(data) })
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { profile, problem, load }
}

function LoadProblem({ problem, onRetry }: { problem: Problem; onRetry: () => void }) {
  return (
    <div className="actions">
      <ProblemText problem={problem} />
      <button type="button" className="button secondary" onClick={onRetry}>
        {text.tryAgain}
      </button>
    </div>
  )
}

export function MyProfile() {
  const { profile, problem, load } = useProfile()
  const { saved } = (useLocation().state ?? {}) as { saved?: string }
  return (
    <main className="screen profile" aria-busy={!profile && !problem}>
      <title>{`${text.tabs.myProfile} · ${text.appName}`}</title>
      <section>
        <div className="title-row">
          <h1>{text.tabs.myProfile}</h1>
          <Link to={`${page}/rediger`} className="text-button">
            {text.myProfile.edit}
          </Link>
        </div>
        <p role="status" className="saved">
          {saved}
        </p>
        {problem && <LoadProblem problem={problem} onRetry={load} />}
        {profile && (
          <dl className="rows">
            <Detail label={text.name}>{profile.name}</Detail>
            <Detail label={text.phone}>{profile.phone}</Detail>
            <Detail label={text.email}>{profile.email}</Detail>
            <Detail label={text.address.label}>
              {profile.address ? addressText(profile.address) : <span className="empty">{text.address.empty}</span>}
            </Detail>
          </dl>
        )}
      </section>
      <section>
        <h2>{text.myProfile.account}</h2>
        <div className="rows">
          <Link to={`${page}/adgangskode`} className="row">
            {text.changePassword.title}
            <ForwardIcon />
          </Link>
          {/* Only this phone is signed out, not the member's other phones or computers. */}
          <button type="button" className="row" onClick={() => supabase.auth.signOut({ scope: 'local' })}>
            {text.signOut}
          </button>
        </div>
      </section>
    </main>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function EditProfile() {
  const { profile, problem, load } = useProfile()
  const navigate = useNavigate()

  if (!profile) {
    return (
      <main className="screen form-screen" aria-busy={!problem}>
        <title>{`${text.editProfile.title} · ${text.appName}`}</title>
        <div className="form-top">
          <BackButton to={page} />
        </div>
        <h1>{text.editProfile.title}</h1>
        {problem && <LoadProblem problem={problem} onRetry={load} />}
      </main>
    )
  }
  return (
    <Form
      back={page}
      title={text.editProfile.title}
      submitLabel={text.save}
      onSubmit={async (values) => {
        const problems = problemsWithDetails(values)
        if (Object.keys(problems).length) return problems
        const { name, phone } = values
        const { error, status } = await supabase.rpc('update_my_profile', { name, phone, ...pickedAddress(values) })
        if (error) return refusedDetails({ ...error, status })
        navigate(page, { state: { saved: text.editProfile.saved } })
      }}
    >
      <Field name="name" label={text.name} defaultValue={profile.name} autoComplete="name" />
      <Field name="phone" label={text.phone} defaultValue={profile.phone} type="tel" autoComplete="tel" />
      <AddressField label={text.address.optional} help={text.address.help} defaultValue={profile.address} />
      <dl className="fixed-detail">
        <Detail label={text.email}>
          {profile.email}
          <span className="help">{text.editProfile.emailHelp}</span>
        </Detail>
      </dl>
    </Form>
  )
}

export function ChangePassword() {
  const navigate = useNavigate()
  const done = () => navigate(page, { state: { saved: text.changePassword.saved } })
  // The password we tried to save when the connection was lost. It may have been saved.
  const uncertain = useRef<string>(undefined)
  return (
    <Form
      back={page}
      title={text.changePassword.title}
      intro={text.changePassword.intro}
      submitLabel={text.save}
      onSubmit={async ({ current = '', password = '' }) => {
        const problem = await problemWithPassword(password)
        if (!current || problem) {
          return { current: current ? undefined : 'current_password_invalid', password: problem }
        }

        const { data } = await supabase.auth.getSession()
        const email = data.session?.user.email ?? ''
        // Someone who signed in with an emailed code could change the password without the current one.
        // Signing in with it first makes sure that it is always asked for.
        const signedIn = await supabase.auth.signInWithPassword({ email, password: current })
        if (signedIn.error?.code === 'invalid_credentials') {
          if (uncertain.current === password) {
            const { error } = await supabase.auth.signInWithPassword({ email, password })
            if (!error) return done()
          }
          return { current: 'current_password_invalid' }
        }
        if (signedIn.error) return { form: problemFrom(signedIn.error) }

        const { error } = await supabase.auth.updateUser({ password, current_password: current })
        if (error) {
          const reason = problemFrom(error)
          if (reason === 'no_connection') uncertain.current = password
          return { [reason === 'same_password' ? 'password' : 'form']: reason }
        }
        done()
      }}
    >
      <PasswordField name="current" label={text.changePassword.current} autoComplete="current-password" />
      <PasswordField name="password" label={text.newPassword} help={text.passwordHelp} autoComplete="new-password" />
    </Form>
  )
}
