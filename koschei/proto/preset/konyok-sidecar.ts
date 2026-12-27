/**
 * konyok sidecar for the dsh Desktop (Electron) shell: SPEC + SKETCH, not built or tested inside the shell yet.
 * Target file in the dsh fork: apps/desktop/src/konyok-sidecar.ts, wired in apps/desktop/src/main.ts.
 *
 * Lifecycle choice: a CHILD of the Electron main process, not a launchd agent.
 *   - konyok lives exactly as long as the app: quit = SIGTERM (serve.toml shutdown_grace_s = 5) -> nothing keeps
 *     listening or holding GPU memory after the window is gone; no plist, no login item, no admin rights.
 *   - port + bearer are fresh per launch and known only to this process, its konyok child and its Host child.
 *   - launchd would keep models warm across app restarts, but leaves a background server the person did not start,
 *     needs install/uninstall steps, and outlives an uninstall that forgets the plist. Not worth it for a desktop app.
 *
 * Wiring in main.ts (dsh 0.2.2-rc.3):
 *   - before `backend.start(...)` in reconcileBackend(): `await konyok.start()`; that sets process.env.KONYOK_BASE_URL,
 *     KONYOK_API_KEY and DSH_TELEMETRY_DISABLED=1 BEFORE HostProcess spawns the Host (host-process.ts passes
 *     `this.environment` = process.env to the child through desktopNodeEnvironment).
 *     Start konyok first and do not wait for a model: /health answers in < 1 s with no model loaded (measured).
 *   - in the quit path (where stopOperationReports()/backend.stop() run): `await konyok.stop()` after the Host stopped.
 *   - a "Models..." menu item / window: list (`konyok list` JSON), pull (user click only), choose -> konyok.restart().
 *     Restarting konyok does not restart the Host: open dsh sessions survive; only a generation running at that
 *     moment fails (the Host's llm-retry retries it).
 *
 * Shell-level items (cannot live in the profile, because the UI layer sits above bundles):
 *   1. DSH_TELEMETRY_DISABLED=1 for the Host (launcher patch, applied after every layer).
 *   2. Updates: no feed. electron-builder `publish: null`, and do not construct DesktopUpdateCoordinator /
 *      DesktopMandatoryUpdatePolicy (main.ts ~705, ~445): they poll a feed every ~10 min and a policy origin
 *      `/api/v0/check_client_update`. The menu item "Check for Updates..." goes away; updates = download a new DMG.
 *   3. Account: welcome-backend.ts read() calls account.state(); treat a missing `account` namespace as
 *      signed-out so preset.yml can disable `deepseek-account` outright (today it is kept mounted on loopback origins).
 *      Platform WebContentsView (platform-view.ts) is unreachable without an account; drop it with item 3.
 *   4. Package set: leave out packages whose only job is cloud/telemetry (session-telemetry-otel,
 *      host-product-telemetry-otel, client-product-analytics, llm-deepseek-account, deepseek-account once item 3 is
 *      done, web-search-deepseek, web-deepseek-api) and the optional bundles that fetch from the internet
 *      (experimental voice-input -> hf-mirror.com, cot-translation -> translate.googleapis.com, plugin-market,
 *      liveshare). Then a UI edit cannot re-enable them: the row has no code to load.
 *   5. DSH_HOME: set to <userData>/dsh before the Host starts, so this app never shares ~/.dsh with a CLI dsh.
 *   6. Bundle: PROFILE_TEMPLATES-based manifest in project-manager.ts gets '@oy-ai/konyok-dsh-preset' appended
 *      (createPluginProfile, createDevelopmentProjectMetadata, sanitizeProfile for "disable third-party plugins"),
 *      and the package ships inside app.asar/dsh/node_modules like the official bundles.
 */
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

export interface KonyokPaths {
  /** <app>/Contents/Resources/konyok/konyok (signed with the app); the folder also holds lib/ for CUDA builds. */
  readonly binary: string
  /** serve.toml.tmpl shipped beside the binary. */
  readonly template: string
  /** <userData>/konyok: serve.toml, bearer (0600), models/ (cache), state.json ({ model, nCtx }). */
  readonly dir: string
}

interface State { model?: string; nCtx: number }

/** Free loopback port: listen on 0, read it, close. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as { port: number }).port
      s.close(() => resolve(port))
    })
  })
}

export class KonyokSidecar {
  private child: ChildProcess | undefined
  private port = 0
  private bearer = ''

  constructor(private readonly paths: KonyokPaths, private readonly device: string) {}

  private get cacheDir(): string { return join(this.paths.dir, 'models') }

  private state(): State {
    const f = join(this.paths.dir, 'state.json')
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as State : { nCtx: 32768 }
  }

  /** The cached refs (no network). */
  async list(): Promise<string[]> {
    const { stdout } = await run(this.paths.binary, ['list', '--cache-dir', this.cacheDir, '--offline'],
      { env: { ...process.env, HH_OFFLINE: '1' } })
    const out = JSON.parse(stdout) as { models: Array<{ ref?: string; reference?: string }> }
    return out.models.map(m => m.ref ?? m.reference ?? '').filter(Boolean)
  }

  /**
   * Download a model: ONLY from an explicit click in the Models window (never at startup, never from the agent).
   * The only network the bundle does: huggingface.co / registry.ollama.ai / the https URL given.
   */
  pull(ref: string, onProgress: (line: string) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env }
      delete env.HH_OFFLINE
      const p = spawn(this.paths.binary, ['pull', ref, '--cache-dir', this.cacheDir], { env, stdio: ['ignore', 'pipe', 'pipe'] })
      p.stderr.setEncoding('utf8').on('data', (c: string) => onProgress(c))
      p.once('error', reject)
      p.once('exit', code => code === 0 ? resolve() : reject(new Error(`konyok pull exited ${String(code)}`)))
    })
  }

  private render(st: State, cached: string[]): string {
    const tmpl = readFileSync(this.paths.template, 'utf8')
    const cut = tmpl.indexOf('# ---- the chosen model')
    const withModel = st.model !== undefined && cached.includes(st.model)
    const body = withModel ? tmpl : tmpl.slice(0, cut)   // an uncached ref would fail konyok's startup (measured)
    return body
      .replaceAll('{{PORT}}', String(this.port))
      .replaceAll('{{BEARER_FILE}}', join(this.paths.dir, 'bearer'))
      .replaceAll('{{CACHE_DIR}}', this.cacheDir)
      .replaceAll('{{DEVICE}}', this.device)
      .replaceAll('{{N_CTX}}', String(st.nCtx))
      .replaceAll('{{MODEL_REF}}', st.model ?? '')
  }

  /** Start (or restart after a model change). Sets the Host's environment the first time. */
  async start(): Promise<void> {
    mkdirSync(this.cacheDir, { recursive: true, mode: 0o700 })
    if (this.bearer === '') {
      this.bearer = randomBytes(32).toString('base64url')
      writeFileSync(join(this.paths.dir, 'bearer'), this.bearer, { mode: 0o600 })
      this.port = await freePort()
      process.env.KONYOK_BASE_URL = `http://127.0.0.1:${String(this.port)}/v1`
      process.env.KONYOK_API_KEY = this.bearer          // never logged, never written to the profile
      process.env.DSH_TELEMETRY_DISABLED = '1'
    }
    const conf = join(this.paths.dir, 'serve.toml')
    writeFileSync(conf, this.render(this.state(), await this.list()), { mode: 0o600 })
    const env = { ...process.env, HH_OFFLINE: '1' }
    delete env.KONYOK_API_KEY                             // konyok reads its bearer from the file
    this.child = spawn(this.paths.binary, ['serve', '--config', conf], { env, stdio: ['ignore', 'ignore', 'pipe'] })
    await this.waitHealthy()
  }

  private async waitHealthy(): Promise<void> {
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${String(this.port)}/health`)   // bearer_exempt by default
        if (r.ok) return
      } catch { /* not up yet */ }
      await new Promise(r => setTimeout(r, 100))
    }
    throw new Error('konyok did not become healthy in 10 s')
  }

  async stop(): Promise<void> {
    const c = this.child
    if (c === undefined || c.exitCode !== null) return
    await new Promise<void>(resolve => {
      const t = setTimeout(() => { c.kill('SIGKILL') }, 8000)    // shutdown_grace_s = 5 + margin
      c.once('exit', () => { clearTimeout(t); resolve() })
      c.kill('SIGTERM')
    })
    this.child = undefined
  }

  /** Same port and bearer, new serve.toml (model chosen / pulled): the Host keeps running. */
  async restart(): Promise<void> { await this.stop(); await this.start() }
}
