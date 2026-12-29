import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { promisify } from 'node:util'
import { expect, onTestFinished, test } from 'vitest'

// The check of the previous app asks the live version which release it is. See docs/testing.md.

const run = promisify(execFile)

/** Stands in for the live version, and asks it. */
async function ask(status: number, answer: string) {
  const live = createServer((request, response) => {
    response.statusCode = request.url === '/release.txt' ? status : 404
    response.end(answer)
  })
  await new Promise<void>((resolve) => live.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => void live.close())
  const { stdout } = await run('scripts/live-release.sh', [`http://127.0.0.1:${(live.address() as AddressInfo).port}`], {
    env: { ...process.env, no_proxy: '127.0.0.1', NO_PROXY: '127.0.0.1' },
  })
  return stdout.trim()
}

test('the live version says which commit it was made from', async () => {
  const commit = '0123456789abcdef0123456789abcdef01234567'
  expect(await ask(200, `${commit}\n`)).toBe(commit)
})

test('a live version from before releases had a name answers with its first page', async () => {
  expect(await ask(200, '<!doctype html><title>Svendborgturen</title>')).toBe('864880e577a6a67ceeaf48936638620d5ebd1937')
})

test('a live version that does not work is not taken for an old one', async () => {
  await expect(ask(404, 'Not found')).rejects.toThrow()
  await expect(ask(200, 'Something else')).rejects.toThrow()
})
