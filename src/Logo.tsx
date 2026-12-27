import logo from '../brand/logo.svg'
import { text } from './text'

/** The bridge and the app's name. */
export function Logo({ as: Tag = 'p' }: { as?: 'p' | 'h1' }) {
  return (
    <Tag className="logo">
      <img src={logo} alt="" width="50" height="38" />
      <span>{text.appName}</span>
    </Tag>
  )
}

/** While we find out who is using the app. It takes over from the icon that was tapped. */
export function Opening() {
  return (
    <main className="screen opening">
      <Logo as="h1" />
    </main>
  )
}
