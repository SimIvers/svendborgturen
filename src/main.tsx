import './olderPhones'
import '@fontsource-variable/schibsted-grotesk'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { startBackgroundProgram } from './phone'
import { reportCrashes } from './reporting'
import './styles.css'

reportCrashes()
startBackgroundProgram()

createRoot(document.getElementById('root')!, {
  // The member sees a message, see CrashMessage.tsx. This passes the crash on to reportCrashes as well.
  onCaughtError: (error) => window.reportError(error),
}).render(
  <StrictMode>
    {/* Otherwise a new address waits for other updates, and someone who has just signed up could skip the last step. */}
    <BrowserRouter useTransitions={false}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
