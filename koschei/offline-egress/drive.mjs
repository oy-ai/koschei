// offline-egress gate: drive the running app over loopback CDP (renderer) and the main-process inspector.
// Usage: node drive.mjs <cdpPort> <inspectPort> <modelB> <outDir>
// Prints one JSON result line per step; exits non-zero when a step fails.
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// playwright-core is a dependency of the repository's own test tooling (pnpm store); no download.
const store = fileURLToPath(new URL('../../node_modules/.pnpm/', import.meta.url))
const pinned = readdirSync(store).filter(name => /^playwright-core@1\.\d+\.\d+$/u.test(name)).sort().at(-1)
if (pinned === undefined) throw new Error('offline-egress: playwright-core is not installed (run pnpm install)')
const { chromium } = await import(join(store, pinned, 'node_modules', 'playwright-core', 'index.mjs'))

const [cdpPort, inspectPort, modelB, outDir] = process.argv.slice(2)
const results = []
const record = (step, ok, detail = {}) => {
  const row = { step, ok, ...detail }
  results.push(row)
  console.log(JSON.stringify(row))
}

/** Evaluate an expression in the Electron main process through the Node inspector (loopback only). */
async function mainEvaluate(expression) {
  const targets = await (await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json()
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const reply = new Promise((resolve) => { socket.onmessage = (event) => { const message = JSON.parse(event.data); if (message.id === 1) resolve(message) } })
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  const message = await reply
  socket.close()
  if (message.result?.exceptionDetails !== undefined) throw new Error(JSON.stringify(message.result.exceptionDetails).slice(0, 500))
  return message.result?.result?.value
}

async function appPage(browser, deadlineMs) {
  const deadline = Date.now() + deadlineMs
  while (Date.now() < deadline) {
    const page = browser.contexts().flatMap(context => context.pages()).find(candidate => candidate.url().startsWith('dsh-app://app'))
    if (page !== undefined) {
      const ready = await page.evaluate(() => document.querySelector('textarea, [contenteditable="true"]') !== null).catch(() => false)
      if (ready) return page
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('application page did not become ready')
}

/** Click the allow button of a pending approval card (action row: Reject, <allow label>, [Always allow]). */
async function approvePending(page) {
  const card = page.locator('[data-approval-key]:not([aria-busy="true"])').first()
  if (await card.count() === 0) return false
  const buttons = card.locator('button')
  const labels = await buttons.allInnerTexts()
  for (let index = labels.length - 1; index >= 0; index--) {
    const label = labels[index].trim()
    if (label === '' || /^(Reject|Always allow)$/u.test(label)) continue
    if (await buttons.nth(index).isEnabled()) { await buttons.nth(index).click(); return true }
    return false
  }
  return false
}

/** One attempt: send the prompt in a new session, wait for the expected text in the transcript after it. */
async function chatAttempt(page, prompt, expected, timeoutMs) {
  await page.getByText('New Session').first().click()
  await page.waitForTimeout(1000)
  await page.locator('textarea, [contenteditable="true"]').first().click()
  await page.keyboard.type(prompt)
  const started = Date.now()
  await page.keyboard.press('Enter')
  let tail = ''
  let approvals = 0
  let completedAt
  while (Date.now() - started < timeoutMs) {
    await page.waitForTimeout(1000)
    // dsh's workspace-write sandbox is sandbox-exec, which cannot nest inside the gate's sandbox-exec, so the model
    // asks to escalate; approving runs the command under the gate's outer network-deny profile only.
    if (await approvePending(page)) { approvals++; continue }
    const text = await page.evaluate(() => document.body.innerText)
    const at = text.lastIndexOf(prompt.slice(0, 40))
    tail = at < 0 ? '' : text.slice(at + prompt.length)
    const seconds = (Date.now() - started) / 1000
    if (expected.test(tail)) return { ok: true, seconds, approvals, tail: tail.slice(0, 400) }
    // the turn finished with another answer (a small local model is not deterministic): give the transcript 3 s to
    // settle, then end the attempt instead of waiting out the timeout
    if (/Completed in /u.test(tail)) {
      completedAt ??= Date.now()
      if (Date.now() - completedAt >= 3000) return { ok: false, seconds, approvals, why: 'completed without the expected answer', tail: tail.slice(-400) }
    }
  }
  return { ok: false, seconds: timeoutMs / 1000, approvals, why: `no answer within ${String(timeoutMs / 1000)} s`, tail: tail.slice(-400) }
}

/**
 * The gate checks the app's egress, not the model: the small local gate models sometimes answer wrong or reason past
 * any budget under host load (release v0.1.0 run 27: the 2B escalated, then "Deep diving" for 5 min; a rerun: the 4B
 * said 17 x 3 = 49). Up to `attempts` tries, each in a new session; failed tries are logged and kept in the result.
 */
async function chatTurn(page, prompt, expected, timeoutMs, attempts = 3) {
  const tries = []
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const result = await chatAttempt(page, prompt, expected, timeoutMs)
    if (result.ok) return { ...result, attempt, earlier: tries }
    tries.push({ attempt, seconds: result.seconds, approvals: result.approvals, why: result.why, tail: result.tail })
    console.log(JSON.stringify({ step: 'chat-attempt', ok: false, attempt, why: result.why, tail: result.tail }))
  }
  throw new Error(`no expected answer in ${String(attempts)} attempts: ${JSON.stringify(tries)}`)
}

const launched = Number(process.env.GATE_LAUNCHED_MS ?? Date.now())
let browser
try {
  for (let attempt = 0; attempt < 120 && browser === undefined; attempt++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`) }
    catch { await new Promise(resolve => setTimeout(resolve, 250)) }
  }
  const page = await appPage(browser, 120_000)
  record('startup', true, { seconds_to_ready_composer: (Date.now() - launched) / 1000 })
  await page.screenshot({ path: join(outDir, 'shot-startup.png') })

  const tool = await chatTurn(page, 'Use the bash tool to run: echo KOSCHEI-$((6*7)) and then tell me exactly what it printed.', /Completed[\s\S]*KOSCHEI-42/, 240_000)
  record('chat-tool-turn', true, tool)
  await page.screenshot({ path: join(outDir, 'shot-chat.png') })

  const before = await mainEvaluate('globalThis.__koscheiTest.selectedModel()')
  const switchStarted = Date.now()
  await mainEvaluate(`globalThis.__koscheiTest.switchModel(${JSON.stringify(modelB)})`)
  const after = await mainEvaluate('globalThis.__koscheiTest.selectedModel()')
  record('model-switch', after === modelB && before !== modelB, { before, after, restart_seconds: (Date.now() - switchStarted) / 1000 })

  // an echo, not arithmetic: the turn proves the switched model answers, not that the 4B multiplies right
  const second = await chatTurn(page, 'Reply with exactly this text and nothing else: KOSCHEI-SWITCH-OK', /Completed[\s\S]*KOSCHEI-SWITCH-OK/, 180_000)
  record('chat-after-switch', true, second)

  for (const label of ['Settings', 'Plugins']) {
    await page.getByText(label, { exact: true }).first().click()
    await page.waitForTimeout(2500)
    await page.screenshot({ path: join(outDir, `shot-${label.toLowerCase()}.png`) })
    record(`page-${label.toLowerCase()}`, true)
    await page.keyboard.press('Escape')
  }
} catch (error) {
  record('error', false, { message: error instanceof Error ? error.message : String(error) })
} finally {
  writeFileSync(join(outDir, 'drive.json'), `${JSON.stringify(results, null, 2)}\n`)
  await browser?.close().catch(() => undefined)
}
process.exit(results.every(row => row.ok) ? 0 : 1)
