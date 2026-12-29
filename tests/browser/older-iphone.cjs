// Runs inside the container that older-iphone.spec.ts starts, with a Playwright from 2022. So it is not a normal test.
const { webkit } = require('playwright-core')

async function useTheApp({ address, email, password, driver }) {
  const browser = await webkit.launch()
  const page = await browser.newPage({ locale: 'da-DK', viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(10_000)
  const crashes = []
  page.on('pageerror', ({ message }) => crashes.push(message))
  try {
    // The first page, for someone who has just been sent the link.
    await page.goto(address)
    await page.click('text=Opret profil')
    await page.waitForSelector('h1:has-text("Hvad er din e-mail?")')

    await page.goto(`${address}/log-ind`)
    await page.fill('input[type="email"]', email)
    await page.fill('input[type="password"]', password)
    await page.click('button:has-text("Log ind")')

    // Booking uses most of what an older phone could lack: the window that slides up, and a limit on the wait.
    await page.click(`article:has-text("${driver}") button:has-text("Book plads")`)
    await page.click('dialog button:has-text("Book plads")')
    await page.waitForSelector('text=Du har fået en plads.')
    await page.waitForSelector(`article:has-text("${driver}") >> text=12 34 56 78`)
  } catch (error) {
    crashes.push(error.message)
  }
  if (process.env.PICTURE) await page.screenshot({ path: process.env.PICTURE })
  await browser.close()
  return { safari: browser.version(), crashes }
}

useTheApp(JSON.parse(process.env.VISIT)).then((result) => console.log(JSON.stringify(result)))
