import { chromium } from '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-proto/node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core/index.mjs'
const b = await chromium.connectOverCDP('http://127.0.0.1:47920')
const p = b.contexts()[0].pages().find(p => p.url().startsWith('dsh-app://'))
await p.getByText('New Session').first().click()
await p.waitForTimeout(1500)
await p.locator('textarea, [contenteditable="true"]').first().click()
await p.keyboard.type('What is 17 times 3? Answer with just the number, no tools.')
await p.keyboard.press('Enter')
for (let i = 0; i < 100; i++) {
  await p.waitForTimeout(3000)
  const t = await p.evaluate(() => document.body.innerText)
  if (/\b51\b/.test(t) || /failed/i.test(t)) { console.log('t+'+(i+1)*3+'s', t.slice(-900).replace(/\n+/g,' | ')); break }
}
await p.screenshot({ path: '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/shot-chat2.png' })
process.exit(0)
