/**
 * Draws every icon in public/ from the logo in brand/. Run it after changing the logo:
 *   node scripts/make-icons.ts
 * The test version gets the colours the other way round and a TEST strip, so nobody mixes the two up.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const green = '#17494D'
const white = '#FFFFFF'
const rust = '#9A3820'

const bridge = (file: string, colour: string) =>
  /<g id="bridge"[\s\S]*<\/g>/.exec(readFileSync(`brand/${file}`, 'utf8'))![0].replaceAll(green, colour)

const svg = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${content}</svg>`

/** `scale` below 1 keeps the bridge clear of the edges, for phones that cut the icon to a circle. */
function icon(version: 'live' | 'test', { corner = 0, scale = 1, file = 'logo.svg' } = {}) {
  const live = version === 'live'
  const strip = live
    ? ''
    : `<rect y="70" width="100" height="30" fill="${rust}"/>
       <text x="50" y="${scale === 1 ? 90.5 : 86}" text-anchor="middle" font-family="Schibsted Grotesk" font-weight="800"
         font-size="${scale === 1 ? 20 : 17}" letter-spacing="1.5" fill="${white}">TEST</text>`
  const size = live ? scale : scale * 0.8
  // The live bridge is centred. The test bridge stands on the strip.
  const top = live ? 50 - 52 * size : 70 - 86 * size
  return svg(`
    <clipPath id="edge"><rect width="100" height="100" rx="${corner}"/></clipPath>
    <g clip-path="url(#edge)">
      <rect width="100" height="100" fill="${live ? green : white}"/>
      <g transform="translate(${50 - 50 * size} ${top}) scale(${size})">${bridge(file, live ? white : green)}</g>
      ${strip}
    </g>`)
}

const tab = (version: 'live' | 'test') =>
  version === 'live'
    ? icon('live', { corner: 20, file: 'logo-small.svg' })
    : // Letters would be too small to read here, so the light colours and the strip tell the two apart.
      icon('test', { corner: 20, file: 'logo-small.svg' }).replace(/<text[\s\S]*<\/text>/, '')

const font = readFileSync('node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage()

async function save(name: string, pixels: number, drawing: string) {
  await page.setViewportSize({ width: pixels, height: pixels })
  await page.setContent(`<style>
    @font-face { font-family: 'Schibsted Grotesk'; font-weight: 400 900; src: url(data:font/woff2;base64,${font.toString('base64')}) }
    body { margin: 0 } svg { display: block; width: ${pixels}px }
  </style>${drawing}`)
  await page.evaluate(() => document.fonts.ready)
  writeFileSync(`public/${name}.png`, await page.screenshot({ omitBackground: true }))
}

for (const version of ['live', 'test'] as const) {
  await save(`icon-${version}-192`, 192, icon(version, { corner: 22 }))
  await save(`icon-${version}-512`, 512, icon(version, { corner: 22 }))
  await save(`icon-${version}-maskable-512`, 512, icon(version, { scale: 0.8 }))
  // iPhones round the corners themselves.
  await save(`apple-touch-icon-${version}`, 180, icon(version))
  await save(`tab-icon-${version}`, 48, tab(version))
}
// Android only uses the shape, and gives it its own colour.
await save('badge', 96, svg(bridge('logo-small.svg', white)))

await browser.close()
