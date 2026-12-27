import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { reportCrash } from '../../src/errorReports'

// What a report says about a crash, for the ways that iPhones and Android phones describe one.
// The browser tests only run in Chromium, and there a crash can't be given a chosen text.

const reporter = { dsn: 'https://made-up-key@reports.example.com/42', version: 'test', part: 'app' } as const
let sent: string[]

beforeEach(() => {
  sent = []
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    sent.push(body)
    return new Response('{}')
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function reported(message: string, stack = '') {
  await reportCrash(reporter, Object.assign(new Error(message), { stack }))
  return JSON.parse(sent.at(-1)!.split('\n')[2]!).exception.values[0]
}

const place = { filename: 'index-B_x-1.js', abs_path: 'https://app.example.com/assets/index-B_x-1.js', lineno: 12, colno: 345 }

test.each([
  ['Android', 'TypeError: made up\n    at new Trip (https://app.example.com/assets/index-B_x-1.js:12:345)\n    at Array.map (<anonymous>)'],
  ['iPhone', 'Trip@https://app.example.com/assets/index-B_x-1.js:12:345\nmap@[native code]'],
])('a crash on %s says where in the code it went wrong', async (_, stack) => {
  expect((await reported('made up', stack)).stacktrace.frames).toMatchObject([{ ...place, function: 'Trip' }])
})

test('the address that the member was looking at is left out', async () => {
  const stack = 'global code@https://app.example.com/find-ture?tur=made-up-trip:1:1'

  expect((await reported('made up', stack)).stacktrace.frames).toEqual([])
})

test.each([
  ['Unexpected token \'A\', "Asta Prøve"... is not valid JSON', 'Unexpected token …'],
  ['JSON Parse error: Unexpected identifier “Asta”', 'JSON Parse error: Unexpected identifier …'],
  ["Can't find variable: trip", "Can't find variable: trip"],
  ["Can't use 'Asta", "Can't use …"],
  ['No answer for asta@example.com', 'No answer for …'],
  ['No answer for +45 12 34 56 78', 'No answer for …'],
  ['error #31; visit https://react.dev/errors/31?args[]=Asta', 'error #31; visit https://react.dev/errors/31…'],
])('the text %s is reported as %s', async (message, harmless) => {
  expect((await reported(message)).value).toBe(harmless)
})
