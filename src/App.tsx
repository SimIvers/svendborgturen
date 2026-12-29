import { useEffect, useRef } from 'react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router'
import { ChangeTrip } from './ChangeTrip'
import { ComputerNote } from './ComputerNote'
import { CatchCrash } from './CrashMessage'
import { DeleteAccount } from './DeleteAccount'
import { FindTrips } from './FindTrips'
import { ForgottenPassword, ResetPassword } from './ForgottenPassword'
import { ProblemText } from './Form'
import { ProfileIcon, SearchIcon, TripsIcon } from './icons'
import { Opening } from './Logo'
import { ChangePassword, EditProfile, MyProfile } from './MyProfile'
import { MyTrips } from './MyTrips'
import { forgetClosedReminder, NotificationReminder, useNotificationReminder, type TabContext } from './NotificationReminder'
import { OfferTrip } from './OfferTrip'
import { disconnectPhone, isComputer } from './phone'
import { Privacy, privacyPage } from './Privacy'
import { feedbackPage, SendFeedback } from './SendFeedback'
import { SignIn } from './SignIn'
import { CodeStep, EmailStep, FinishSignUp } from './SignUp'
import { isTestVersion, TestVersionMark } from './testVersion'
import { text } from './text'
import { TripNewsProvider, useNews } from './TripNews'
import { TurnOnNotifications } from './TurnOnNotifications'
import { useAccount } from './useAccount'
import { useNewRelease } from './useNewRelease'
import { useNotifications } from './useNotifications'
import { useNotificationTaps } from './useNotificationTaps'
import { Welcome } from './Welcome'

export function App() {
  const { account, refresh } = useAccount()
  useNotificationTaps()
  const isOpeningAgain = useNewRelease()
  // Anyone can read it, whether they are signed in, halfway through signing up or without a connection.
  const isPrivacy = useLocation().pathname === privacyPage
  return (
    <>
      {isComputer && <ComputerNote />}
      <div className="app" aria-busy={account === 'loading' && !isPrivacy}>
        {isTestVersion && <TestVersionMark />}
        <CatchCrash>
          {isOpeningAgain ? (
            <Opening />
          ) : isPrivacy ? (
            <Privacy />
          ) : (
            <AccountScreens account={account} refresh={refresh} />
          )}
        </CatchCrash>
      </div>
    </>
  )
}

function AccountScreens({ account, refresh }: ReturnType<typeof useAccount>) {
  switch (account) {
    case 'loading':
      return <Opening />
    case 'visitor':
      return <VisitorScreens />
    case 'unfinished':
      return <FinishSignUp onDone={refresh} />
    case 'member':
      return <MemberScreens />
    case 'unreachable':
      return <Unreachable onRetry={refresh} />
  }
}

function VisitorScreens() {
  useEffect(() => {
    disconnectPhone()
    forgetClosedReminder()
  }, [])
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
  { path: '/find-ture', label: text.tabs.findTrips, Icon: SearchIcon, screen: <FindTrips /> },
  { path: '/mine-ture', label: text.tabs.myTrips, Icon: TripsIcon, screen: <MyTrips /> },
  { path: '/min-profil', label: text.tabs.myProfile, Icon: ProfileIcon, screen: <MyProfile /> },
]

function MemberScreens() {
  return (
    <Routes>
      <Route
        element={
          <TripNewsProvider>
            <Tabs />
          </TripNewsProvider>
        }
      >
        {tabs.map(({ path, screen }) => (
          <Route key={path} path={path} element={screen} />
        ))}
      </Route>
      <Route path="/tilbyd-tur" element={<OfferTrip />} />
      <Route path="/notifikationer" element={<TurnOnNotifications />} />
      <Route path="/mine-ture/:id/aendr" element={<ChangeTrip />} />
      <Route path="/min-profil/rediger" element={<EditProfile />} />
      <Route path="/min-profil/adgangskode" element={<ChangePassword />} />
      <Route path={feedbackPage} element={<SendFeedback />} />
      <Route path="/min-profil/slet" element={<DeleteAccount />} />
      <Route path="*" element={<Navigate to="/find-ture" replace />} />
    </Routes>
  )
}

/** A tab's screen with the tabs below it. Forms have a back arrow instead. */
function Tabs() {
  const { unseen } = useNews()
  const { pathname } = useLocation()
  const notifications = useNotifications(pathname)
  const reminder = useNotificationReminder(notifications)
  const nav = useRef<HTMLElement>(null)
  return (
    <>
      {/* Each tab has its own, so the others still work when one crashes. */}
      <CatchCrash key={pathname}>
        <Outlet context={{ notifications, isReminded: reminder.isShown } satisfies TabContext} />
      </CatchCrash>
      <div className="bottom">
        {reminder.isShown && (
          <NotificationReminder
            notifications={notifications}
            onClose={() => {
              reminder.close()
              // The button that had the focus goes away.
              nav.current?.focus()
            }}
          />
        )}
        <nav ref={nav} tabIndex={-1} className="tabs" aria-label={text.tabs.label}>
          {tabs.map(({ path, label, Icon }) => (
            <NavLink key={path} to={path} className="tab">
              <Icon />
              {label}
              {path === '/mine-ture' && unseen.length > 0 && (
                <>
                  <span className="tab-mark" aria-hidden="true">
                    {unseen.length}
                  </span>
                  <span className="visually-hidden"> {text.news.count(unseen.length)}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </>
  )
}
