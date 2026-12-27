import { chromium } from '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-proto/node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core/index.mjs'
const b = await chromium.connectOverCDP('http://127.0.0.1:47920')
const p = b.contexts()[0].pages().find(p => p.url().startsWith('dsh-app://'))
const ed = p.locator('textarea, [contenteditable="true"]').first()
await ed.click()
await p.keyboard.type('Reply with exactly: OFFLINE-OK. Do not use any tools.')
await p.keyboard.press('Enter')
console.log('sent', new Date().toISOString())
for (let i = 0; i < 60; i++) {
  await p.waitForTimeout(5000)
  const t = await p.evaluate(() => document.body.innerText)
  if (/OFFLINE-OK[\s\S]*OFFLINE-OK/.test(t) || i % 6 === 5) console.log('t+' + (i+1)*5 + 's:', t.slice(-600).replace(/\n+/g,' | '))
  if (/OFFLINE-OK[\s\S]*OFFLINE-OK/.test(t)) break
}
await p.screenshot({ path: '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/shot-chat.png' })
