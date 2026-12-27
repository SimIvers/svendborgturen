import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router'
import { ForgottenPassword, ResetPassword } from './ForgottenPassword'
import { ProblemText } from './Form'
import { ProfileIcon, SearchIcon, TripsIcon } from './icons'
import { ChangePassword, EditProfile, MyProfile } from './MyProfile'
import { SignIn } from './SignIn'
import { CodeStep, EmailStep, FinishSignUp } from './SignUp'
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
      <Route path="/glemt-adgangskode" element={<ForgottenPassword />} />
      <Route path="/glemt-adgangskode/kode" element={<ResetPassword />} />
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
  { path: '/find-ture', label: text.tabs.findTrips, Icon: SearchIcon, screen: <Screen title={text.tabs.findTrips} /> },
  { path: '/mine-ture', label: text.tabs.myTrips, Icon: TripsIcon, screen: <Screen title={text.tabs.myTrips} /> },
  { path: '/min-profil', label: text.tabs.myProfile, Icon: ProfileIcon, screen: <MyProfile /> },
]

function MemberScreens() {
  return (
    <Routes>
      <Route element={<Tabs />}>
        {tabs.map(({ path, screen }) => (
          <Route key={path} path={path} element={screen} />
        ))}
      </Route>
      <Route path="/min-profil/rediger" element={<EditProfile />} />
      <Route path="/min-profil/adgangskode" element={<ChangePassword />} />
      <Route path="*" element={<Navigate to="/find-ture" replace />} />
    </Routes>
  )
}

/** A tab's screen with the tabs below it. Forms have a back arrow instead. */
function Tabs() {
  return (
    <>
      <Outlet />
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

function Screen({ title }: { title: string }) {
  return (
    <main className="screen">
      <title>{`${title} · ${text.appName}`}</title>
      <h1>{title}</h1>
    </main>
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
