import { chromium } from '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-proto/node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core/index.mjs'
const b = await chromium.connectOverCDP('http://127.0.0.1:47920')
for (const c of b.contexts()) for (const p of c.pages()) {
  const url = p.url().replace(/token=[^&]+/, 'token=REDACTED')
  console.log('PAGE', url, '|', await p.title())
  const t = await p.evaluate(() => document.body?.innerText?.slice(0, 1500))
  console.log(t)
  await p.screenshot({ path: '/private/tmp/claude-501/s/994649417558/scratchpad/dsh-offline/shot-' + Date.now() + '.png' })
}
await b.close().catch(()=>{})
