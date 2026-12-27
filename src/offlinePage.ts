import { text } from './text'

/** On its own, because scripts/security-headers.ts must tell the browser that exactly this style is ours. */
export const offlineStyle = `
      * { box-sizing: border-box; margin: 0; }
      body { background: #f2f5f4; color: #17211f; font: 1rem/1.5 system-ui, sans-serif; }
      main {
        display: grid; gap: 24px; max-width: 480px; margin: 0 auto;
        padding: calc(24px + env(safe-area-inset-top)) 20px 24px;
      }
      h1 { font-size: 1.75rem; line-height: 1.2; }
      a {
        display: flex; align-items: center; justify-content: center; min-height: 52px; border-radius: 10px;
        background: #17494d; color: #fff; font-size: 1.0625rem; font-weight: 600; text-decoration: none;
      }
      a:focus-visible { outline: 3px solid #17494d; outline-offset: 2px; }
    `

/**
 * What a phone shows when the app is opened without internet. The build makes it (vite.config.ts), and the phone saves it
 * (public/service-worker.js). It is on its own, because nothing else can be fetched then: no pictures, fonts or code.
 * It looks like the message for someone who loses the connection while the app is open.
 */
export const offlinePage = () => `<!doctype html>
<html lang="da">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#F2F5F4" />
    <title>${text.appName}</title>
    <style>${offlineStyle}</style>
  </head>
  <body>
    <main>
      <h1>${text.appName}</h1>
      <p>${text.problems.no_connection}</p>
      <!-- Without an address, it opens the screen that the member wanted. -->
      <a href="">${text.tryAgain}</a>
    </main>
  </body>
</html>
`
