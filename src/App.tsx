import { Navigate, NavLink, Route, Routes } from 'react-router'
import { ProfileIcon, SearchIcon, TripsIcon } from './icons'
import { text } from './text'

const tabs = [
  { path: '/find-ture', label: text.tabs.findTrips, Icon: SearchIcon },
  { path: '/mine-ture', label: text.tabs.myTrips, Icon: TripsIcon },
  { path: '/min-profil', label: text.tabs.myProfile, Icon: ProfileIcon },
]

export function App() {
  return (
    <div className="app">
      <Routes>
        {tabs.map(({ path, label }) => (
          <Route key={path} path={path} element={<Screen title={label} />} />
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
    </div>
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
