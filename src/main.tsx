import '@fontsource-variable/schibsted-grotesk'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { reportCrashes } from './reporting'
import './styles.css'

reportCrashes()

createRoot(document.getElementById('root')!, {
  // The member sees a message, see CrashMessage.tsx. This passes the crash on to reportCrashes as well.
  onCaughtError: (error) => window.reportError(error),
}).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
