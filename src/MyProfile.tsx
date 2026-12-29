import { useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AddressField } from './AddressField'
import { addressText } from './addresses'
import { pickedAddress, problemsWithDetails, refusedDetails } from './details'
import { Field, Form, FormLoading, LoadProblem, PasswordField } from './Form'
import { humanCheck } from './humanCheck'
import { ForwardIcon } from './icons'
import { Logo } from './Logo'
import { NotificationSettings } from './NotificationParts'
import { useTabContext } from './NotificationReminder'
import { problemWithPassword } from './passwords'
import { privacyPage } from './Privacy'
import { problemFrom } from './problems'
import { feedbackPage } from './SendFeedback'
import { supabase } from './supabase'
import { text } from './text'
import { useProfile } from './useProfile'

const page = '/min-profil'

export function MyProfile() {
  const { profile, problem, load } = useProfile()
  const { notifications } = useTabContext()
  const { saved } = (useLocation().state ?? {}) as { saved?: string }
  return (
    <main className="screen profile" aria-busy={!profile && !problem}>
      <title>{`${text.tabs.myProfile} · ${text.appName}`}</title>
      <section>
        <Logo />
        <div className="title-row">
          <h1>{text.tabs.myProfile}</h1>
          <Link to={`${page}/rediger`} className="text-button">
            {text.myProfile.edit}
          </Link>
        </div>
        <p role="status" className="saved">
          {saved}
        </p>
        {problem && (
          <LoadProblem
            problem={problem}
            onRetry={() => {
              load()
              notifications.load()
            }}
          />
        )}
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
      <section className="notification-section">
        <h2>{text.notifications.heading}</h2>
        {/* Without a connection, one message about it is enough. */}
        {!problem && <NotificationSettings notifications={notifications} />}
        <Link to="/notifikationer" className="row">
          {text.notifications.guide}
          <ForwardIcon />
        </Link>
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
          <Link to={`${page}/slet`} className="row">
            {text.deleteAccount.open}
            <ForwardIcon />
          </Link>
        </div>
      </section>
      <section>
        <h2>{text.myProfile.improve}</h2>
        <div className="rows">
          <Link to={feedbackPage} className="row">
            {text.feedback.open}
            <ForwardIcon />
          </Link>
        </div>
      </section>
      <section>
        <h2>{text.myProfile.about}</h2>
        <p className="about">{text.community}</p>
        <div className="rows">
          <div className="detail">
            <span className="help">{text.myProfile.contact}</span>
            <a href={`mailto:${text.contactEmail}`}>{text.contactEmail}</a>
          </div>
          <Link to={privacyPage} state={{ from: page }} className="row">
            {text.privacy.title}
            <ForwardIcon />
          </Link>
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

  if (!profile) return <FormLoading title={text.editProfile.title} back={page} problem={problem} onRetry={load} />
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
        const signedIn = await supabase.auth.signInWithPassword({
          email,
          password: current,
          options: await humanCheck(),
        })
        if (signedIn.error?.code === 'invalid_credentials') {
          if (uncertain.current === password) {
            const { error } = await supabase.auth.signInWithPassword({ email, password, options: await humanCheck() })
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
