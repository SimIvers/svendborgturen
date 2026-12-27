import { useNavigate } from 'react-router'
import { supabase } from './supabase'
import { text } from './text'

export const isTestVersion = import.meta.env.MODE === 'test'

/** A new address each time. No email can ever be delivered to example.com. */
export const madeUpEmail = () => `test-${crypto.randomUUID().slice(0, 8)}@example.com`

/** The bar at the top of every screen of the test version. */
export function TestVersionMark() {
  const navigate = useNavigate()
  return (
    <header className="test-version">
      <meta name="robots" content="noindex" />
      <p>
        <strong>{text.testVersion.name}</strong> {text.testVersion.warning}
      </p>
      <button
        type="button"
        onClick={async () => {
          // First, because signing out waits for the server, and by then the person may have moved on.
          navigate('/')
          await supabase.auth.signOut({ scope: 'local' })
        }}
      >
        {text.testVersion.startOver}
      </button>
    </header>
  )
}
