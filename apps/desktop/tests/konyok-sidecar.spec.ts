import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { KonyokSidecar, type KonyokPaths } from '../src/konyok-sidecar.ts'

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(), execFile: vi.fn(), createServer: vi.fn(), existsSync: vi.fn(), mkdirSync: vi.fn(),
  readFileSync: vi.fn(), writeFileSync: vi.fn(), fetch: vi.fn(),
}))

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(), spawn: mocks.spawn, execFile: mocks.execFile,
}))

vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs')>(), existsSync: mocks.existsSync, mkdirSync: mocks.mkdirSync,
  readFileSync: mocks.readFileSync, writeFileSync: mocks.writeFileSync,
}))

vi.mock('node:net', async importOriginal => ({
  ...await importOriginal<typeof import('node:net')>(), createServer: mocks.createServer,
}))

type ExecDone = (error: Error | null, result: { readonly stdout: string }) => void

interface SpawnOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly signal?: AbortSignal
}

interface SpawnRecord {
  readonly command: string
  readonly args: readonly string[]
  readonly options: SpawnOptions
  readonly child: FakeChild
}

interface WriteRecord {
  readonly path: string
  readonly body: string
  readonly options: { readonly mode?: number }
}

interface ListRecord {
  readonly args: readonly string[]
  readonly env: NodeJS.ProcessEnv | undefined
}

class FakeStream extends EventEmitter {
  setEncoding(_encoding: string): this { return this }
}

class FakeChild extends EventEmitter {
  exitCode: number | null = null
  signalCode: string | null = null
  readonly stderr = new FakeStream()
  readonly kill = vi.fn(() => true)
}

class FakeServer extends EventEmitter {
  addressValue: { readonly port: number } | string | null = { port: 41_234 }
  bindError: Error | undefined
  listen(_port: number, _host: string, callback: () => void): void {
    if (this.bindError !== undefined) { this.emit('error', this.bindError); return }
    callback()
  }
  close(callback?: () => void): void { callback?.() }
  address(): { readonly port: number } | string | null { return this.addressValue }
}

const PATHS: KonyokPaths = { binary: '/opt/konyok/konyok', template: '/opt/konyok/serve.toml', dir: '/var/lib/konyok' }
const CACHE_DIR = '/var/lib/konyok/models'
const CONFIG_FILE = '/var/lib/konyok/serve.toml'
const TEMPLATE = 'port = "{{PORT}}"\nbare = {{PORT}}\nbearer_file = "{{BEARER_FILE}}"\ncache_dir = "{{CACHE_DIR}}"\ndevice = "{{DEVICE}}"\nn_ctx = {{N_CTX}}\n# ---- the chosen model\nmodel = "{{MODEL_REF}}"'
const TEMPLATE_NO_MARKER = TEMPLATE.slice(0, TEMPLATE.indexOf('# ---- the chosen model'))
const RENDERED = 'port = 41234\nbare = 41234\nbearer_file = "/var/lib/konyok/bearer"\ncache_dir = "/var/lib/konyok/models"\ndevice = "metal:0"\nn_ctx = 8192\n'

const live: FakeChild[] = []
const listResponses: string[] = []
let spawns: SpawnRecord[] = []
let writes: WriteRecord[] = []
let listings: ListRecord[] = []
let sidecar: KonyokSidecar

function nextChild(): FakeChild {
  const child = new FakeChild()
  live.push(child)
  return child
}

function sidecarWith(paths: KonyokPaths = PATHS, log: (line: string) => void = () => {}): KonyokSidecar {
  return new KonyokSidecar(paths, 'metal:0', { contextWindow: 8192 }, log)
}

function exitChild(child: FakeChild, code: number | null, signal: string | null = null): void {
  child.exitCode = code
  child.signalCode = signal
  child.emit('exit', code, signal)
}

function written(path: string): string | undefined {
  return writes.find(entry => entry.path === path)?.body
}

function withState(state: string, template: string = TEMPLATE): void {
  mocks.existsSync.mockImplementation((path: string) => path.endsWith('state.json'))
  mocks.readFileSync.mockImplementation((path: string) => path.endsWith('state.json') ? state : template)
}

beforeEach(() => {
  vi.clearAllMocks()
  live.length = 0
  listResponses.length = 0
  spawns = []
  writes = []
  listings = []
  mocks.existsSync.mockReturnValue(false)
  mocks.readFileSync.mockReturnValue(TEMPLATE)
  mocks.createServer.mockImplementation(() => new FakeServer())
  mocks.execFile.mockImplementation((_command: string, args: readonly string[], options: { env?: NodeJS.ProcessEnv }, done: ExecDone) => {
    listings.push({ args, env: options.env })
    done(null, { stdout: listResponses.shift() ?? '{"models":[]}' })
  })
  mocks.spawn.mockImplementation((command: string, args: readonly string[], options: SpawnOptions) => {
    const child = nextChild()
    spawns.push({ command, args, options, child })
    return child
  })
  mocks.writeFileSync.mockImplementation((path: string, body: string, options: { readonly mode?: number }) => {
    writes.push({ path, body, options })
  })
  mocks.fetch.mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', mocks.fetch)
  sidecar = sidecarWith()
})

afterEach(() => {
  for (const child of live) child.emit('exit', child.exitCode, child.signalCode)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('starts on a fresh port with a private bearer and a sanitized offline environment', async () => {
  vi.stubEnv('KONYOK_API_KEY', 'ambient')
  vi.stubEnv('KONYOK_OFFLINE', '0')
  vi.stubEnv('HF_TOKEN', 'hf-secret')
  vi.stubEnv('HTTP_PROXY', 'http://proxy:3128')
  vi.stubEnv('KEEP_ME', 'kept')
  const log = vi.fn()
  sidecar = sidecarWith(PATHS, log)
  const onceSpy = vi.spyOn(process, 'once')
  await sidecar.start()
  expect(sidecar.baseUrl).toBe('http://127.0.0.1:41234/v1')
  expect(sidecar.running).toBe(true)
  expect(sidecar.hostEnvironment()).toEqual({ KONYOK_BASE_URL: 'http://127.0.0.1:41234/v1', KONYOK_API_KEY: written('/var/lib/konyok/bearer') })
  expect(written('/var/lib/konyok/bearer')).toMatch(/^[\w-]+$/)
  expect(writes[0]?.options).toEqual({ mode: 0o600 })
  expect(mocks.createServer).toHaveBeenCalledOnce()
  expect(mocks.mkdirSync).toHaveBeenCalledWith(PATHS.dir, { recursive: true, mode: 0o700 })
  expect(mocks.mkdirSync).toHaveBeenCalledWith(CACHE_DIR, { recursive: true, mode: 0o700 })
  expect(spawns).toHaveLength(1)
  expect(spawns[0]?.command).toBe(PATHS.binary)
  expect(spawns[0]?.args).toEqual(['serve', '--config', CONFIG_FILE])
  expect(spawns[0]?.options.env).toEqual(expect.objectContaining({ KONYOK_OFFLINE: '1', HF_HUB_OFFLINE: '1', KEEP_ME: 'kept' }))
  expect(spawns[0]?.options.env).not.toHaveProperty('HF_TOKEN')
  expect(spawns[0]?.options.env).not.toHaveProperty('HTTP_PROXY')
  expect(spawns[0]?.options.env).not.toHaveProperty('KONYOK_API_KEY')
  expect(written(CONFIG_FILE)).toBe(RENDERED)
  spawns[0]?.child.stderr.emit('data', 'serving\n\nready')
  expect(log.mock.calls).toEqual([['serving'], ['ready']])
  expect(onceSpy.mock.calls.filter(([event]) => event === 'exit')).toHaveLength(1)
})

it('reuses the port and bearer across a restart and swaps the per-child exit hook', async () => {
  const onceSpy = vi.spyOn(process, 'once')
  const offSpy = vi.spyOn(process, 'off')
  const unexpected: Array<number | null> = []
  sidecar.onUnexpectedExit(code => unexpected.push(code))
  await sidecar.start()
  const [firstHook] = onceSpy.mock.calls.filter(([event]) => event === 'exit').map(([, listener]) => listener)
  const restarting = sidecar.restart()
  expect(spawns[0]?.child.kill).toHaveBeenCalledWith('SIGTERM')
  exitChild(spawns[0]!.child, 0)
  await restarting
  expect(spawns).toHaveLength(2)
  expect(mocks.createServer).toHaveBeenCalledOnce()
  const hooks = onceSpy.mock.calls.filter(([event]) => event === 'exit').map(([, listener]) => listener)
  expect(hooks).toHaveLength(2)
  expect(hooks[1]).not.toBe(hooks[0])
  expect(offSpy).toHaveBeenCalledWith('exit', firstHook)
  expect(unexpected).toEqual([])
  expect(sidecar.baseUrl).toBe('http://127.0.0.1:41234/v1')
  exitChild(spawns[1]!.child, 0)
  expect(unexpected).toEqual([0])
})

it('ignores a start issued while the child is running', async () => {
  await sidecar.start()
  await sidecar.start()
  expect(spawns).toHaveLength(1)
  expect(sidecar.running).toBe(true)
})

it.each([
  { death: { exitCode: 1, signalCode: null }, label: 'exit code 1', message: '1' },
  { death: { exitCode: null, signalCode: 'SIGKILL' }, label: 'signal SIGKILL', message: 'SIGKILL' },
])('fails startup when the child dies during the probe ($label)', async ({ death, message }) => {
  const doomed = nextChild()
  doomed.exitCode = death.exitCode
  doomed.signalCode = death.signalCode
  mocks.spawn.mockReturnValue(doomed)
  await expect(sidecar.start()).rejects.toThrow(`konyok exited during startup (${message})`)
  expect(mocks.fetch).not.toHaveBeenCalled()
  expect(sidecar.running).toBe(false)
  await sidecar.stop()
  expect(sidecar.running).toBe(false)
})

it('keeps probing until the health endpoint answers', async () => {
  mocks.fetch.mockRejectedValueOnce(new Error('connect refused'))
  mocks.fetch.mockResolvedValueOnce({ ok: false })
  await sidecar.start()
  expect(mocks.fetch).toHaveBeenCalledTimes(3)
})

it('gives up after the thirty second probe deadline', async () => {
  mocks.fetch.mockRejectedValue(new Error('connect refused'))
  vi.useFakeTimers()
  const starting = sidecar.start()
  const failure = expect(starting).rejects.toThrow('konyok did not become healthy within 30 s')
  await vi.advanceTimersByTimeAsync(31_000)
  await failure
})

it.each([
  { label: 'a bind error', message: 'bind failed', configure: (server: FakeServer) => { server.bindError = new Error('bind failed') } },
  { label: 'a null address', message: 'konyok: no port', configure: (server: FakeServer) => { server.addressValue = null } },
  { label: 'a pipe address', message: 'konyok: no port', configure: (server: FakeServer) => { server.addressValue = '/run/konyok.sock' } },
])('rejects startup when the free port probe meets $label', async ({ message, configure }) => {
  const server = new FakeServer()
  configure(server)
  mocks.createServer.mockReturnValue(server)
  await expect(sidecar.start()).rejects.toThrow(message)
  expect(mocks.spawn).not.toHaveBeenCalled()
})

it('lists cached models and normalizes the konyok report', async () => {
  vi.stubEnv('HF_TOKEN', 'hf-secret')
  vi.stubEnv('HTTPS_PROXY', 'http://proxy:3128')
  vi.stubEnv('KEEP_ME', 'kept')
  const cache = sidecarWith({ ...PATHS, cacheDir: '/var/cache/konyok' })
  listResponses.push('{}', '{"models":[{"ref":"org/a","size_bytes":10,"intact":true},{"ref":"org/b","size_bytes":"huge","intact":false},{"size_bytes":9},{"ref":"org/c"}]}')
  expect(await cache.list()).toEqual([])
  expect(await cache.list()).toEqual([
    { ref: 'org/a', sizeBytes: 10, intact: true },
    { ref: 'org/b', sizeBytes: 0, intact: false },
    { ref: 'org/c', sizeBytes: 0, intact: true },
  ])
  expect(mocks.mkdirSync).toHaveBeenCalledWith('/var/cache/konyok', { recursive: true, mode: 0o700 })
  expect(listings[0]?.args).toEqual(['list', '--offline', '--cache-dir', '/var/cache/konyok'])
  expect(listings[0]?.env).toEqual(expect.objectContaining({ HF_HUB_OFFLINE: '1', KEEP_ME: 'kept' }))
  expect(listings[0]?.env).not.toHaveProperty('HF_TOKEN')
  expect(listings[0]?.env).not.toHaveProperty('HTTPS_PROXY')
})

it('persists the chosen model beside the context window', () => {
  expect(sidecar.selectedModel()).toBeUndefined()
  sidecar.select('org/m1')
  expect(writes.at(-1)).toEqual({ path: '/var/lib/konyok/state.json', body: '{\n  "nCtx": 8192,\n  "model": "org/m1"\n}\n', options: { mode: 0o600 } })
  withState('{"nCtx": 8192, "model": "org/m1"}')
  expect(sidecar.selectedModel()).toBe('org/m1')
})

it('serves a chosen model that is present in the cache', async () => {
  withState('{"nCtx":4096,"model":"org/m1"}')
  listResponses.push('{"models":[{"ref":"org/m1","size_bytes":1,"intact":true}]}')
  await sidecar.start()
  expect(written(CONFIG_FILE)).toBe('port = 41234\nbare = 41234\nbearer_file = "/var/lib/konyok/bearer"\ncache_dir = "/var/lib/konyok/models"\ndevice = "metal:0"\nn_ctx = 4096\n# ---- the chosen model\nmodel = "org/m1"')
})

it('drops a chosen model that the cache does not have yet', async () => {
  withState('{"model":"org/missing"}')
  await sidecar.start()
  expect(written(CONFIG_FILE)).toBe(RENDERED)
  expect(sidecar.selectedModel()).toBe('org/missing')
})

it('keeps the whole template when it carries no model section', async () => {
  withState('{"nCtx":2048}', TEMPLATE_NO_MARKER)
  await sidecar.start()
  expect(written(CONFIG_FILE)).toBe('port = 41234\nbare = 41234\nbearer_file = "/var/lib/konyok/bearer"\ncache_dir = "/var/lib/konyok/models"\ndevice = "metal:0"\nn_ctx = 2048\n')
})

it('pulls a model, reports progress lines and forwards an abort signal', async () => {
  vi.stubEnv('KONYOK_OFFLINE', '0')
  vi.stubEnv('HF_HUB_OFFLINE', '0')
  vi.stubEnv('HF_TOKEN', 'hf-secret')
  vi.stubEnv('HTTP_PROXY', 'http://proxy:3128')
  vi.stubEnv('KEEP_ME', 'kept')
  const progress: string[] = []
  const pulling = sidecar.pull('org/m2', line => progress.push(line))
  expect(spawns[0]?.args).toEqual(['pull', 'org/m2', '--cache-dir', CACHE_DIR])
  expect(spawns[0]?.options.env).toEqual(expect.objectContaining({ KEEP_ME: 'kept' }))
  expect(spawns[0]?.options.env).not.toHaveProperty('KONYOK_OFFLINE')
  expect(spawns[0]?.options.env).not.toHaveProperty('HF_HUB_OFFLINE')
  expect(spawns[0]?.options.env).not.toHaveProperty('HF_TOKEN')
  expect(spawns[0]?.options.env).not.toHaveProperty('HTTP_PROXY')
  expect(spawns[0]?.options).not.toHaveProperty('signal')
  spawns[0]?.child.stderr.emit('data', 'downloading\r\n50 percent\r\n')
  exitChild(spawns[0]!.child, 0)
  await pulling
  expect(progress).toEqual(['downloading', '50 percent'])
  const controller = new AbortController()
  const cancelled = sidecar.pull('org/m2', () => {}, controller.signal)
  expect(spawns[1]?.options.signal).toBe(controller.signal)
  exitChild(spawns[1]!.child, 0)
  await cancelled
})

it('rejects a pull that fails to spawn or exits nonzero', async () => {
  const spawnFailure = sidecar.pull('org/m2', () => {})
  spawns[0]?.child.emit('error', new Error('spawn eacces'))
  await expect(spawnFailure).rejects.toThrow('spawn eacces')
  const failed = sidecar.pull('org/m3', () => {})
  exitChild(spawns[1]!.child, 1)
  await expect(failed).rejects.toThrow('konyok pull exited with 1')
  const signaled = sidecar.pull('org/m4', () => {})
  exitChild(spawns[2]!.child, null, 'SIGKILL')
  await expect(signaled).rejects.toThrow('konyok pull exited with null')
})

it('observes unexpected exits and honors the disposer', async () => {
  const onceSpy = vi.spyOn(process, 'once')
  const offSpy = vi.spyOn(process, 'off')
  const seen: Array<number | null> = []
  await sidecar.start()
  const disposeFirst = sidecar.onUnexpectedExit(code => seen.push(code))
  exitChild(spawns[0]!.child, 3)
  expect(seen).toEqual([3])
  disposeFirst()
  expect(sidecar.baseUrl).toBe('http://127.0.0.1:41234/v1')
  await sidecar.start()
  expect(spawns).toHaveLength(2)
  const hooks = onceSpy.mock.calls.filter(([event]) => event === 'exit').map(([, listener]) => listener)
  expect(hooks).toHaveLength(2)
  expect(offSpy).toHaveBeenCalledWith('exit', hooks[0])
  const disposed: Array<number | null> = []
  const disposeSecond = sidecar.onUnexpectedExit(code => disposed.push(code))
  disposeSecond()
  exitChild(spawns[1]!.child, 0)
  expect(disposed).toEqual([])
  expect(seen).toEqual([3])
  expect(offSpy).toHaveBeenCalledWith('exit', hooks[1])
})

it('kills the child from the process exit hook and logs through the default logger', async () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {})
  const onceSpy = vi.spyOn(process, 'once')
  sidecar = new KonyokSidecar(PATHS, 'metal:0', { contextWindow: 8192 })
  await sidecar.start()
  spawns[0]?.child.stderr.emit('data', 'serving on 41234')
  expect(info).toHaveBeenCalledWith('konyok: serving on 41234')
  const hooks = onceSpy.mock.calls.filter(([event]) => event === 'exit').map(([, listener]) => listener)
  hooks.at(-1)?.()
  expect(spawns[0]?.child.kill).toHaveBeenCalledWith('SIGTERM')
  exitChild(spawns[0]!.child, 0)
})

it('stops and reports nothing when no child exists', async () => {
  expect(sidecar.baseUrl).toBeUndefined()
  expect(sidecar.hostEnvironment()).toEqual({})
  expect(sidecar.selectedModel()).toBeUndefined()
  expect(sidecar.running).toBe(false)
  await sidecar.stop()
  expect(mocks.spawn).not.toHaveBeenCalled()
})

it('terminates the child on stop and waits for its exit', async () => {
  await sidecar.start()
  const stopping = sidecar.stop()
  expect(spawns[0]?.child.kill).toHaveBeenCalledWith('SIGTERM')
  exitChild(spawns[0]!.child, 0)
  await stopping
  expect(spawns[0]?.child.kill).toHaveBeenCalledOnce()
})

it('escalates to SIGKILL after the grace period', async () => {
  vi.useFakeTimers()
  await sidecar.start()
  const stopping = sidecar.stop()
  expect(spawns[0]?.child.kill).toHaveBeenCalledWith('SIGTERM')
  await vi.advanceTimersByTimeAsync(8000)
  expect(spawns[0]?.child.kill).toHaveBeenCalledWith('SIGKILL')
  exitChild(spawns[0]!.child, null, 'SIGKILL')
  await stopping
  expect(spawns[0]?.child.kill).toHaveBeenCalledTimes(2)
})
