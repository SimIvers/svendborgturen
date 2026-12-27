import { expect, test } from '@playwright/test'
import { connect } from '../made-up-people'
import { database, signInNewMember } from './people'

test('opening the app counts as using the account, so that it is not deleted as unused', async ({ page }) => {
  await signInNewMember(page)
  const owner = connect(database(), database().secretKey)
  const id = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('-auth-token'))!
    return JSON.parse(localStorage.getItem(key)!).user.id as string
  })
  const lastUsed = async () => (await owner.from('members').select('last_used_on').eq('id', id).single()).data!.last_used_on
  await owner.from('members').update({ last_used_on: '2025-01-01' }).eq('id', id)

  await page.reload()

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' })
  await expect.poll(lastUsed).toBe(today)
})
