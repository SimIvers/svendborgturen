import { Link, useLocation } from 'react-router'
import logo from '../brand/logo.svg'
import { text } from './text'

/** What everyone sees until they sign in. */
export function Welcome() {
  const { accountDeleted } = (useLocation().state ?? {}) as { accountDeleted?: boolean }
  return (
    <main className="screen welcome">
      <title>{text.appName}</title>
      <p className="name">
        <img src={logo} alt="" width="50" height="38" />
        {text.appName}
      </p>
      {accountDeleted && (
        <p role="status" className="saved">
          {text.deleteAccount.done}
        </p>
      )}
      <div className="route" aria-hidden="true">
        <span>{text.welcome.from}</span>
        <span>{text.welcome.to}</span>
      </div>
      <div className="intro">
        <h1>{text.welcome.title}</h1>
        <p>{text.welcome.intro}</p>
        <p>{text.welcome.signUpFirst}</p>
      </div>
      <div className="actions">
        <Link to="/opret-profil" className="button">
          {text.welcome.signUp}
        </Link>
        <Link to="/log-ind" className="button secondary">
          {text.signIn}
        </Link>
      </div>
    </main>
  )
}
