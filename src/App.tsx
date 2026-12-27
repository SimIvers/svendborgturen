import type { ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router'
import { ProblemText } from './Form'
import { ProfileIcon, SearchIcon, TripsIcon } from './icons'
import { SignIn } from './SignIn'
import { CodeStep, EmailStep, FinishSignUp } from './SignUp'
import { supabase } from './supabase'
import { text } from './text'
import { useAccount } from './useAccount'
import { Welcome } from './Welcome'

const isTestVersion = import.meta.env.MODE === 'test'

export function App() {
  const { account, refresh } = useAccount()
  return (
    <div className="app" aria-busy={account === 'loading'}>
      {isTestVersion && <TestVersionMark />}
      {account === 'visitor' && <VisitorScreens />}
      {account === 'unfinished' && <FinishSignUp onDone={refresh} />}
      {account === 'member' && <MemberScreens />}
      {account === 'unreachable' && <Unreachable onRetry={refresh} />}
    </div>
  )
}

function VisitorScreens() {
  return (
    <Routes>
      <Route path="/opret-profil" element={<EmailStep />} />
      <Route path="/opret-profil/kode" element={<CodeStep />} />
      <Route path="/log-ind" element={<SignIn />} />
      <Route path="*" element={<Welcome />} />
    </Routes>
  )
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="screen form-screen">
      <h1>{text.appName}</h1>
      <ProblemText problem="no_connection" />
      <button type="button" className="button" onClick={onRetry}>
        {text.tryAgain}
      </button>
    </main>
  )
}

const tabs = [
  { path: '/find-ture', label: text.tabs.findTrips, Icon: SearchIcon },
  { path: '/mine-ture', label: text.tabs.myTrips, Icon: TripsIcon },
  { path: '/min-profil', label: text.tabs.myProfile, Icon: ProfileIcon, content: <SignOut /> },
]

function MemberScreens() {
  return (
    <>
      <Routes>
        {tabs.map(({ path, label, content }) => (
          <Route key={path} path={path} element={<Screen title={label}>{content}</Screen>} />
        ))}
        <Route path="*" element={<Navigate to="/find-ture" replace />} />
      </Routes>
      <nav className="tabs" aria-label={text.tabs.label}>
        {tabs.map(({ path, label, Icon }) => (
          <NavLink key={path} to={path} className="tab">
            <Icon />
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  )
}

function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="screen">
      <title>{`${title} · ${text.appName}`}</title>
      <h1>{title}</h1>
      {children}
    </main>
  )
}

function SignOut() {
  return (
    // Only this phone is signed out, not the member's other phones or computers.
    <button type="button" className="button secondary sign-out" onClick={() => supabase.auth.signOut({ scope: 'local' })}>
      {text.signOut}
    </button>
  )
}

function TestVersionMark() {
  return (
    <header className="test-version">
      <meta name="robots" content="noindex" />
      <strong>{text.testVersion.name}</strong> {text.testVersion.warning}
    </header>
  )
}
