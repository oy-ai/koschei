/**
 * konyok inference server as a child process of the Electron main process.
 *
 * Lifecycle: konyok lives exactly as long as the application. Every launch picks a fresh free loopback port and a
 * random bearer; both reach only this process, the konyok child (through a 0600 bearer file) and the Desktop Host
 * (through `hostEnvironment()`). A model switch restarts konyok on the same port with the same bearer, so the Host
 * and its sessions keep running. konyok serves with `[pull] offline = true` and `KONYOK_OFFLINE=1`; the only network
 * access is `pull()`, which runs only after an explicit user action in the Models menu.
 */

import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** Files the sidecar reads and owns. */
export interface KonyokPaths {
  /** konyok executable (packaged: `<Resources>/konyok/konyok`). */
  readonly binary: string
  /** serve.toml template shipped beside the executable. */
  readonly template: string
  /** Private state directory: serve.toml, bearer (0600), state.json and the model cache. */
  readonly dir: string
  /** Model cache directory; defaults to `<dir>/models`. */
  readonly cacheDir?: string
}

/** A model in the local cache, as `konyok list` reports it. */
export interface KonyokCachedModel {
  readonly ref: string
  readonly sizeBytes: number
  readonly intact: boolean
}

/** Persisted selection: the model served as `local`, and its context window. */
interface KonyokState {
  readonly model?: string
  readonly nCtx: number
}

/** Free loopback port: listen on port 0, read the assigned port, close. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') { server.close(); reject(new Error('konyok: no port')); return }
      server.close(() => { resolve(address.port) })
    })
  })
}

/** Remove proxy and token variables so konyok never inherits an outbound route or a credential. */
function childEnvironment(offline: boolean): NodeJS.ProcessEnv {
  const dropped = /^(?:KONYOK_API_KEY|KONYOK_OFFLINE|HF_HUB_OFFLINE|HF_TOKEN|HUGGING_FACE_HUB_TOKEN|.*_PROXY|.*_proxy)$/u
  const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !dropped.test(name)))
  return offline ? { ...env, KONYOK_OFFLINE: '1', HF_HUB_OFFLINE: '1' } : env
}

/** konyok `serve` child: start, stop, restart, list and pull. */
export class KonyokSidecar {
  private child: ChildProcess | undefined
  private port = 0
  private bearer = ''
  private exitListeners = new Set<(code: number | null) => void>()
  private readonly cacheDir: string

  /**
   * @param paths - Executable, template and state directory.
   * @param device - konyok device id (`metal:0` on Apple silicon).
   * @param defaults - Context window and the model chosen when none was chosen yet.
   * @param log - Receives konyok's stderr lines (never contains the bearer).
   */
  constructor(
    private readonly paths: KonyokPaths,
    private readonly device: string,
    private readonly defaults: { readonly contextWindow: number },
    private readonly log: (line: string) => void = (line) => { console.info(`konyok: ${line}`) },
  ) {
    this.cacheDir = paths.cacheDir ?? join(paths.dir, 'models')
  }

  /** @returns the loopback base URL of the OpenAI-compatible API, or undefined before the first start. */
  get baseUrl(): string | undefined {
    return this.port === 0 ? undefined : `http://127.0.0.1:${String(this.port)}/v1`
  }

  /** @returns whether the konyok child is running. */
  get running(): boolean {
    return this.child !== undefined && this.child.exitCode === null && this.child.signalCode === null
  }

  /**
   * Environment for the Desktop Host: the provider URL and bearer the profile's konyok provider reads.
   * @returns variables to merge into the Host environment; empty before the first start.
   */
  hostEnvironment(): Record<string, string> {
    const base = this.baseUrl
    return base === undefined ? {} : { KONYOK_BASE_URL: base, KONYOK_API_KEY: this.bearer }
  }

  /** @returns the model reference served as `local`, if one was chosen. */
  selectedModel(): string | undefined {
    return this.readState().model
  }

  /**
   * Choose the model served as `local`; takes effect at the next (re)start.
   * @param ref - konyok model reference already in the cache.
   */
  select(ref: string): void {
    this.writeState({ ...this.readState(), model: ref })
  }

  /**
   * Observe konyok exits that the sidecar did not request.
   * @param listener - Receives the exit code.
   * @returns The disposer.
   */
  onUnexpectedExit(listener: (code: number | null) => void): () => void {
    this.exitListeners.add(listener)
    return () => { this.exitListeners.delete(listener) }
  }

  /** @returns cached models, without network access. */
  async list(): Promise<KonyokCachedModel[]> {
    mkdirSync(this.cacheDir, { recursive: true, mode: 0o700 })
    const { stdout } = await run(this.paths.binary, ['list', '--offline', '--cache-dir', this.cacheDir],
      { env: childEnvironment(true), maxBuffer: 16 * 1024 * 1024 })
    const parsed = JSON.parse(stdout) as { models?: Array<{ ref?: unknown; size_bytes?: unknown; intact?: unknown }> }
    return (parsed.models ?? []).flatMap(model => typeof model.ref === 'string'
      ? [{ ref: model.ref, sizeBytes: typeof model.size_bytes === 'number' ? model.size_bytes : 0, intact: model.intact !== false }]
      : [])
  }

  /**
   * Download a model into the cache. Call only from an explicit user action: this is the one network access.
   * @param ref - konyok model reference.
   * @param onProgress - Receives konyok's progress lines.
   * @param signal - Cancels the download (the partial file stays resumable).
   */
  pull(ref: string, onProgress: (line: string) => void, signal?: AbortSignal): Promise<void> {
    mkdirSync(this.cacheDir, { recursive: true, mode: 0o700 })
    return new Promise((resolve, reject) => {
      const child = spawn(this.paths.binary, ['pull', ref, '--cache-dir', this.cacheDir],
        { env: childEnvironment(false), stdio: ['ignore', 'ignore', 'pipe'], ...(signal === undefined ? {} : { signal }) })
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
        for (const line of chunk.split(/[\r\n]+/u)) if (line.trim() !== '') onProgress(line.trim())
      })
      child.once('error', reject)
      child.once('exit', (code) => { if (code === 0) resolve(); else reject(new Error(`konyok pull exited with ${String(code)}`)) })
    })
  }

  /** Start konyok, or restart it with the current selection. Keeps port and bearer for the process lifetime. */
  async start(): Promise<void> {
    if (this.running) return
    mkdirSync(this.paths.dir, { recursive: true, mode: 0o700 })
    if (this.bearer === '') {
      this.bearer = randomBytes(32).toString('base64url')
      this.port = await freePort()
    }
    const bearerFile = join(this.paths.dir, 'bearer')
    this.writePrivate(bearerFile, this.bearer)
    const cached = await this.list()
    const config = join(this.paths.dir, 'serve.toml')
    this.writePrivate(config, this.render(this.readState(), cached.map(model => model.ref), bearerFile))
    const child = spawn(this.paths.binary, ['serve', '--config', config], { env: childEnvironment(true), stdio: ['ignore', 'ignore', 'pipe'] })
    this.child = child
    // An Electron exit path that cannot wait for stop() still must not leave the engine (and its GPU memory) behind.
    const killOnExit = (): void => { child.kill('SIGTERM') }
    process.once('exit', killOnExit)
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      for (const line of chunk.split('\n')) if (line.trim() !== '') this.log(line.trim())
    })
    child.once('exit', (code) => {
      process.off('exit', killOnExit)
      if (this.child !== child) return
      this.child = undefined
      for (const listener of this.exitListeners) listener(code)
    })
    await this.waitHealthy(child)
  }


  /** Stop konyok: SIGTERM, then SIGKILL after the serve.toml grace period plus a margin. */
  async stop(): Promise<void> {
    const child = this.child
    if (child === undefined) return
    this.child = undefined
    if (child.exitCode !== null || child.signalCode !== null) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => { child.kill('SIGKILL') }, 8000)
      child.once('exit', () => { clearTimeout(timer); resolve() })
      child.kill('SIGTERM')
    })
  }

  /** Restart with a new serve.toml (model chosen or pulled) on the same port and bearer. */
  async restart(): Promise<void> {
    await this.stop()
    await this.start()
  }

  private writePrivate(file: string, data: string): void {
    const preExisting = existsSync(file)
    writeFileSync(file, data, { mode: 0o600 })
    if (preExisting) chmodSync(file, 0o600)
  }

  private readState(): KonyokState {
    const file = join(this.paths.dir, 'state.json')
    const fallback: KonyokState = { nCtx: this.defaults.contextWindow }
    if (!existsSync(file)) return fallback
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<KonyokState>
    return { nCtx: typeof parsed.nCtx === 'number' ? parsed.nCtx : fallback.nCtx,
      ...(typeof parsed.model === 'string' ? { model: parsed.model } : {}) }
  }

  private writeState(state: KonyokState): void {
    mkdirSync(this.paths.dir, { recursive: true, mode: 0o700 })
    this.writePrivate(join(this.paths.dir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`)
  }

  private render(state: KonyokState, cached: readonly string[], bearerFile: string): string {
    const template = readFileSync(this.paths.template, 'utf8')
    const cut = template.indexOf('# ---- the chosen model')
    // A reference missing from the cache fails konyok's startup, so it is left out until it is pulled.
    const withModel = state.model !== undefined && cached.includes(state.model)
    const body = withModel || cut < 0 ? template : template.slice(0, cut)
    const toml = (value: string): string => JSON.stringify(value)
    return body
      .replaceAll('"{{PORT}}"', String(this.port)).replaceAll('{{PORT}}', String(this.port))
      .replaceAll('{{BEARER_FILE}}', toml(bearerFile).slice(1, -1))
      .replaceAll('{{CACHE_DIR}}', toml(this.cacheDir).slice(1, -1))
      .replaceAll('{{DEVICE}}', this.device)
      .replaceAll('{{N_CTX}}', String(state.nCtx))
      .replaceAll('{{MODEL_REF}}', toml(state.model ?? '').slice(1, -1))
  }

  private async waitHealthy(child: ChildProcess): Promise<void> {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`konyok exited during startup (${String(child.exitCode ?? child.signalCode)})`)
      try {
        const response = await fetch(`http://127.0.0.1:${String(this.port)}/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) return
      } catch (_error) { /* not listening yet: retry until the deadline */ }
      await new Promise((resolve) => { setTimeout(resolve, 100) })
    }
    throw new Error('konyok did not become healthy within 30 s')
  }
}
