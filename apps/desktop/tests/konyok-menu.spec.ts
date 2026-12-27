import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { MenuItemConstructorOptions, MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { installKonyokMenu } from '../src/konyok-menu.ts'
import { KonyokSidecar, type KonyokCachedModel } from '../src/konyok-sidecar.ts'
import { PRODUCT, type ProductModel } from '../src/product.ts'

const MODELS = PRODUCT.konyok.models
const DEFAULT_MODEL = PRODUCT.konyok.defaultModel
const needs = (model: ProductModel | undefined): string =>
  `${model?.name}: ${model?.downloadGb} GB to download, needs ${model?.memoryGb} GB of memory.`
const INTERNET_LABEL = 'Allow internet tools (web fetch, plugin install)…'
const RESTART_LABEL = 'Restart local engine'
const CANCEL_LABEL = 'Cancel download'
const RUNNING_LABEL = 'Local engine running'
const STOPPED_LABEL = 'Local engine stopped'
const SWITCHING_LABEL = 'Switching model…'

afterEach(() => {
  vi.restoreAllMocks()
})

function setup(options: {
  readonly models?: readonly ProductModel[]
  readonly defaultModel?: string
  readonly memoryGb?: number
  readonly selected?: string | undefined
  readonly running?: boolean
  readonly cached?: KonyokCachedModel[]
} = {}) {
  const sidecar = new KonyokSidecar(
    { binary: 'konyok', template: 'serve.toml', dir: join(tmpdir(), 'konyok-menu-spec') },
    'metal:0',
    { contextWindow: 1024 },
  )
  Object.defineProperty(sidecar, 'running', { get: () => options.running ?? false })
  const list = vi.spyOn(sidecar, 'list').mockResolvedValue(options.cached ?? [])
  const selectedModel = vi.spyOn(sidecar, 'selectedModel').mockReturnValue(options.selected)
  const select = vi.spyOn(sidecar, 'select').mockImplementation(() => {})
  const restart = vi.spyOn(sidecar, 'restart').mockResolvedValue(undefined)
  const pull = vi.spyOn(sidecar, 'pull').mockResolvedValue(undefined)
  const dialogs: PromiseWithResolvers<MessageBoxReturnValue>[] = []
  const showMessage = vi.fn((_options: MessageBoxOptions): Promise<MessageBoxReturnValue> => {
    const gate = Promise.withResolvers<MessageBoxReturnValue>()
    dialogs.push(gate)
    return gate.promise
  })
  const refresh = vi.fn(() => {})
  const progress = vi.fn(() => {})
  const internetTools = vi.fn(() => false)
  const setInternetTools = vi.fn(() => Promise.resolve())
  const menu = installKonyokMenu({
    sidecar,
    models: options.models ?? MODELS,
    defaultModel: options.defaultModel ?? DEFAULT_MODEL,
    memoryGb: options.memoryGb ?? 64,
    refresh,
    showMessage,
    progress,
    internetTools,
    setInternetTools,
  })
  return { list, selectedModel, select, restart, pull, dialogs, showMessage, refresh, progress, internetTools, setInternetTools, menu }
}

function entriesOf(menu: MenuItemConstructorOptions): MenuItemConstructorOptions[] {
  return Array.isArray(menu.submenu) ? menu.submenu : []
}

function labels(menu: MenuItemConstructorOptions): string[] {
  return entriesOf(menu).map(entry => entry.label ?? entry.type ?? '')
}

function itemAt(menu: MenuItemConstructorOptions, index: number): MenuItemConstructorOptions {
  const item = entriesOf(menu).at(index)
  expect(item, `menu entry ${String(index)}`).toBeDefined()
  return item!
}

function clickItem(menu: MenuItemConstructorOptions, label: string): void {
  const item = entriesOf(menu).find(entry => entry.label === label)
  expect(item, `menu item ${label}`).toBeDefined()
  const click = item?.click as (() => void) | undefined
  click?.()
}

async function settle(): Promise<void> {
  await new Promise((resolve) => { setImmediate(resolve) })
}

function cachedModels(models: readonly ProductModel[]): KonyokCachedModel[] {
  return models.map(model => ({ ref: model.ref, sizeBytes: 1, intact: true }))
}

function pullRejectingOnAbort(): typeof KonyokSidecar.prototype.pull {
  return (_ref, _onProgress, signal) =>
    new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
    })
}

it('builds the Models menu from the product model list', async () => {
  const f = setup({ selected: MODELS[1]?.ref })
  await f.menu.reload()
  expect(f.refresh).toHaveBeenCalledOnce()
  const menu = f.menu.template()
  expect(menu.label).toBe('Models')
  expect(labels(menu)).toEqual([
    ...MODELS.map(model => `${model.name} — download`),
    'separator',
    STOPPED_LABEL,
    RESTART_LABEL,
    'separator',
    INTERNET_LABEL,
  ])
  MODELS.forEach((model, index) => {
    expect(itemAt(menu, index)).toMatchObject({ label: `${model.name} — download`, type: 'checkbox', checked: false, enabled: true })
  })
  expect(itemAt(menu, MODELS.length)).toMatchObject({ type: 'separator' })
  expect(itemAt(menu, MODELS.length + 1)).toMatchObject({ label: STOPPED_LABEL, enabled: false })
  expect(itemAt(menu, MODELS.length + 2)).toMatchObject({ label: RESTART_LABEL, enabled: true })
  expect(itemAt(menu, MODELS.length + 3)).toMatchObject({ type: 'separator' })
  expect(itemAt(menu, MODELS.length + 4)).toMatchObject({ label: INTERNET_LABEL, type: 'checkbox', checked: false })
  expect(f.showMessage).not.toHaveBeenCalled()
})

it('marks the selected model and switches through a sidecar restart', async () => {
  const f = setup({ selected: MODELS[0]?.ref, running: true, cached: cachedModels(MODELS.slice(0, 2)) })
  await f.menu.reload()
  const menu = f.menu.template()
  expect(itemAt(menu, 0)).toMatchObject({ label: MODELS[0]?.name, type: 'checkbox', checked: true, enabled: true })
  expect(itemAt(menu, 1)).toMatchObject({ label: MODELS[1]?.name, checked: false })
  expect(itemAt(menu, MODELS.length + 1)).toMatchObject({ label: RUNNING_LABEL })
  const restartGate = Promise.withResolvers<undefined>()
  f.restart.mockImplementation(() => restartGate.promise)
  clickItem(menu, MODELS[1]?.name ?? '')
  await vi.waitFor(() => { expect(f.select).toHaveBeenCalledWith(MODELS[1]?.ref) })
  expect(f.restart).toHaveBeenCalledOnce()
  const switching = f.menu.template()
  expect(itemAt(switching, 0)).toMatchObject({ enabled: false })
  expect(itemAt(switching, 1)).toMatchObject({ enabled: false })
  expect(itemAt(switching, MODELS.length + 1)).toMatchObject({ label: SWITCHING_LABEL, enabled: false })
  expect(itemAt(switching, MODELS.length + 2)).toMatchObject({ enabled: false })
  restartGate.resolve(undefined)
  await vi.waitFor(() => { expect(f.refresh).toHaveBeenCalledTimes(3) })
  const done = f.menu.template()
  expect(itemAt(done, MODELS.length + 1)).toMatchObject({ label: RUNNING_LABEL })
  expect(itemAt(done, 0)).toMatchObject({ enabled: true })
})

it('downloads a model after confirmation, reports progress, then switches to it', async () => {
  const f = setup()
  const lines: Array<(line: string) => void> = []
  const pulled: string[] = []
  const pullGate = Promise.withResolvers<undefined>()
  f.pull.mockImplementation((ref: string, onProgress: (line: string) => void): Promise<void> => {
    pulled.push(ref)
    lines.push(onProgress)
    onProgress('fetching 42.5%')
    onProgress('fetching 43%')
    onProgress('still fetching')
    return pullGate.promise
  })
  clickItem(f.menu.template(), `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  expect(f.showMessage).toHaveBeenCalledWith({
    type: 'question', title: 'Download model', message: `Download ${MODELS[0]?.name}?`,
    detail: `${needs(MODELS[0])} This computer has 64 GB.`
      + ' The model is downloaded from huggingface.co. This is the only time the app uses the internet; '
      + 'everything you write stays on this computer.',
    buttons: ['Download', 'Cancel'], defaultId: 0, cancelId: 1,
  })
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await vi.waitFor(() => { expect(f.pull).toHaveBeenCalledOnce() })
  expect(pulled).toEqual([MODELS[0]?.ref])
  expect(f.progress).toHaveBeenNthCalledWith(1, 0.425)
  expect(f.progress).toHaveBeenNthCalledWith(2, 0.43)
  expect(f.progress).toHaveBeenCalledTimes(2)
  const downloading = f.menu.template()
  expect(itemAt(downloading, 0)).toMatchObject({ enabled: false })
  expect(itemAt(downloading, MODELS.length + 1)).toMatchObject({ label: 'Downloading… 43%', enabled: false })
  expect(itemAt(downloading, MODELS.length + 2)).toMatchObject({ label: CANCEL_LABEL })
  expect(itemAt(downloading, MODELS.length + 3)).toMatchObject({ label: RESTART_LABEL, enabled: false })
  f.selectedModel.mockReturnValue(MODELS[0]?.ref)
  f.list.mockResolvedValue([
    { ref: MODELS[0]?.ref ?? '', sizeBytes: 10, intact: true },
    { ref: 'hf:broken/old:q', sizeBytes: 1, intact: false },
  ])
  pullGate.resolve(undefined)
  await vi.waitFor(() => { expect(f.select).toHaveBeenCalledWith(MODELS[0]?.ref) })
  await vi.waitFor(() => { expect(f.restart).toHaveBeenCalledOnce() })
  expect(f.progress).toHaveBeenNthCalledWith(3, -1)
  lines[0]?.('late 99%')
  expect(f.progress).toHaveBeenCalledTimes(3)
  const done = f.menu.template()
  expect(itemAt(done, 0)).toMatchObject({ label: MODELS[0]?.name, checked: true })
  expect(itemAt(done, MODELS.length + 1)).toMatchObject({ label: STOPPED_LABEL })
  expect(labels(done)).not.toContain(CANCEL_LABEL)
  expect(f.showMessage).toHaveBeenCalledOnce()
})

it('stops when the download confirmation is cancelled', async () => {
  const f = setup()
  clickItem(f.menu.template(), `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  f.dialogs[0]!.resolve({ response: 1, checkboxChecked: false })
  await settle()
  expect(f.pull).not.toHaveBeenCalled()
  expect(f.progress).not.toHaveBeenCalled()
  expect(labels(f.menu.template())).not.toContain(CANCEL_LABEL)
  f.menu.dispose()
  await settle()
  expect(f.progress).not.toHaveBeenCalled()
})

it('ignores further model clicks while a download is running', async () => {
  const f = setup()
  const pullGate = Promise.withResolvers<undefined>()
  f.pull.mockImplementation(() => pullGate.promise)
  const menu = f.menu.template()
  clickItem(menu, `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await vi.waitFor(() => { expect(f.pull).toHaveBeenCalledOnce() })
  const during = f.menu.template()
  for (const model of MODELS) clickItem(during, `${model.name} — download`)
  expect(f.showMessage).toHaveBeenCalledOnce()
  expect(f.pull).toHaveBeenCalledOnce()
  pullGate.resolve(undefined)
  await settle()
})

it('cancels a running download through the menu item and through dispose', async () => {
  for (const stop of ['cancel', 'dispose'] as const) {
    const f = setup()
    f.pull.mockImplementation(pullRejectingOnAbort())
    const menu = f.menu.template()
    clickItem(menu, `${MODELS[0]?.name} — download`)
    await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
    f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
    await vi.waitFor(() => { expect(f.pull).toHaveBeenCalledOnce() })
    if (stop === 'cancel') clickItem(f.menu.template(), CANCEL_LABEL)
    else f.menu.dispose()
    await settle()
    expect(f.progress).toHaveBeenCalledWith(-1)
    expect(f.showMessage).toHaveBeenCalledOnce()
    expect(labels(f.menu.template())).not.toContain(CANCEL_LABEL)
    expect(itemAt(f.menu.template(), MODELS.length + 1)).toMatchObject({ label: STOPPED_LABEL })
  }
})

it('reports a failed download and stays stopped', async () => {
  const f = setup()
  f.pull.mockRejectedValue(new Error('disk full'))
  const menu = f.menu.template()
  clickItem(menu, `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await vi.waitFor(() => { expect(f.pull).toHaveBeenCalledOnce() })
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledTimes(2) })
  expect(f.showMessage).toHaveBeenNthCalledWith(2, {
    type: 'error', title: 'Download model', message: `${MODELS[0]?.name} could not be downloaded.`,
    detail: 'disk full', buttons: ['OK'],
  })
  expect(f.progress).toHaveBeenCalledWith(-1)
  const after = f.menu.template()
  expect(itemAt(after, MODELS.length + 1)).toMatchObject({ label: STOPPED_LABEL })
  expect(labels(after)).not.toContain(CANCEL_LABEL)
})

it('stringifies a non-Error download failure', async () => {
  const f = setup()
  f.pull.mockImplementation(() => { throw 'plain failure' })
  const menu = f.menu.template()
  clickItem(menu, `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await vi.waitFor(() => { expect(f.pull).toHaveBeenCalledOnce() })
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledTimes(2) })
  expect(f.showMessage).toHaveBeenNthCalledWith(2, expect.objectContaining({
    type: 'error', title: 'Download model', detail: 'plain failure',
  }))
  expect(f.progress).toHaveBeenCalledWith(-1)
})

it('logs a failed model switch and rebuilds the menu', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const f = setup({ selected: MODELS[0]?.ref, running: true, cached: cachedModels(MODELS.slice(0, 1)) })
  await f.menu.reload()
  f.restart.mockRejectedValue(new Error('restart failed'))
  const menu = f.menu.template()
  expect(itemAt(menu, 0)).toMatchObject({ checked: true })
  clickItem(menu, MODELS[0]?.name ?? '')
  await vi.waitFor(() => { expect(f.select).toHaveBeenCalledWith(MODELS[0]?.ref) })
  await vi.waitFor(() => { expect(errors).toHaveBeenCalledOnce() })
  expect(errors).toHaveBeenCalledWith('konyok menu:', expect.any(Error))
  expect(f.refresh).toHaveBeenCalledTimes(3)
  const after = f.menu.template()
  expect(itemAt(after, MODELS.length + 1)).toMatchObject({ label: RUNNING_LABEL })
  expect(itemAt(after, 0)).toMatchObject({ enabled: true })
})

it('restarts the local engine from the menu and reports failures', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const f = setup({ running: true })
  f.restart.mockRejectedValueOnce(new Error('restart failed'))
  const menu = f.menu.template()
  clickItem(menu, RESTART_LABEL)
  await vi.waitFor(() => { expect(errors).toHaveBeenCalledWith('konyok restart:', expect.any(Error)) })
  expect(f.refresh).toHaveBeenCalledOnce()
  clickItem(menu, RESTART_LABEL)
  await vi.waitFor(() => { expect(f.refresh).toHaveBeenCalledTimes(2) })
  expect(f.restart).toHaveBeenCalledTimes(2)
})

it('toggles the internet tools permission from the menu', async () => {
  const f = setup()
  const off = f.menu.template()
  expect(itemAt(off, MODELS.length + 4)).toMatchObject({ label: INTERNET_LABEL, type: 'checkbox', checked: false })
  clickItem(off, INTERNET_LABEL)
  await vi.waitFor(() => { expect(f.setInternetTools).toHaveBeenCalledWith(true) })
  expect(f.refresh).toHaveBeenCalledOnce()
  f.internetTools.mockReturnValue(true)
  expect(itemAt(f.menu.template(), MODELS.length + 4)).toMatchObject({ checked: true })
})

it('offers the recommended first model and downloads it without a second question', async () => {
  const f = setup()
  const offering = f.menu.offerFirstModel()
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  expect(f.showMessage).toHaveBeenCalledWith({
    type: 'info', title: 'Choose a local model', message: 'No local model is installed yet.',
    detail: `This computer has 64 GB of memory. The best model for it is ${MODELS[0]?.name}.\n\n`
      + `${MODELS.map(needs).join('\n')}\n\n`
      + 'Models are downloaded from huggingface.co; this is the only time the app uses the internet. '
      + 'All models are in the Models menu.',
    buttons: [MODELS[0]?.name, MODELS.at(-1)?.name, 'Later'], defaultId: 0, cancelId: 2,
  })
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await offering
  expect(f.pull).toHaveBeenCalledWith(MODELS[0]?.ref, expect.any(Function), expect.anything())
  expect(f.select).toHaveBeenCalledWith(MODELS[0]?.ref)
  expect(f.restart).toHaveBeenCalledOnce()
  expect(f.showMessage).toHaveBeenCalledOnce()
})

it('honours the small-model and later choices of the first offer', async () => {
  const later = setup()
  const laterOffer = later.menu.offerFirstModel()
  await vi.waitFor(() => { expect(later.showMessage).toHaveBeenCalledOnce() })
  later.dialogs[0]!.resolve({ response: 2, checkboxChecked: false })
  await laterOffer
  expect(later.pull).not.toHaveBeenCalled()

  const small = setup()
  const smallOffer = small.menu.offerFirstModel()
  await vi.waitFor(() => { expect(small.showMessage).toHaveBeenCalledOnce() })
  small.dialogs[0]!.resolve({ response: 1, checkboxChecked: false })
  await smallOffer
  expect(small.pull).toHaveBeenCalledWith(MODELS.at(-1)?.ref, expect.any(Function), expect.anything())
})

it.each([[48, 1, 3], [16, 2, 3], [8, 3, 3], [4, 4, 2]])('recommends a model that fits a computer with %i GB', async (memoryGb, index, buttons) => {
  const f = setup({ memoryGb })
  const offering = f.menu.offerFirstModel()
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  expect(f.showMessage.mock.calls[0]?.[0].buttons).toHaveLength(buttons)
  f.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await offering
  expect(f.pull).toHaveBeenCalledWith(MODELS[index]?.ref, expect.any(Function), expect.anything())
})

it('warns before downloading a model that is too large for the computer', async () => {
  const f = setup({ memoryGb: 16 })
  clickItem(f.menu.template(), `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  expect(f.showMessage.mock.calls[0]?.[0].detail).toContain('too large for this computer')
  f.dialogs[0]!.resolve({ response: 1, checkboxChecked: false })
  await settle()
  expect(f.pull).not.toHaveBeenCalled()
})

it('falls back to the first offered model when the default is not in the list', async () => {
  const f = setup({ defaultModel: 'hf:nowhere/model:q' })
  const offering = f.menu.offerFirstModel()
  await vi.waitFor(() => { expect(f.showMessage).toHaveBeenCalledOnce() })
  f.dialogs[0]!.resolve({ response: 2, checkboxChecked: false })
  await offering
  expect(f.showMessage).toHaveBeenCalledWith(expect.objectContaining({
    detail: expect.stringContaining(`The best model for it is ${MODELS[0]?.name}.`) as string,
  }))
  expect(f.pull).not.toHaveBeenCalled()
})

it('skips the first-model offer when a model is cached or a download is running', async () => {
  const cached = setup({ cached: cachedModels(MODELS.slice(0, 1)) })
  await cached.menu.reload()
  await cached.menu.offerFirstModel()
  expect(cached.showMessage).not.toHaveBeenCalled()

  const pulling = setup()
  const pullGate = Promise.withResolvers<undefined>()
  pulling.pull.mockImplementation(() => pullGate.promise)
  const menu = pulling.menu.template()
  clickItem(menu, `${MODELS[0]?.name} — download`)
  await vi.waitFor(() => { expect(pulling.showMessage).toHaveBeenCalledOnce() })
  pulling.dialogs[0]!.resolve({ response: 0, checkboxChecked: false })
  await vi.waitFor(() => { expect(pulling.pull).toHaveBeenCalledOnce() })
  await pulling.menu.offerFirstModel()
  expect(pulling.showMessage).toHaveBeenCalledOnce()
  expect(pulling.showMessage.mock.calls.every(([options]) => options.title === 'Download model')).toBe(true)
  pullGate.resolve(undefined)
  await settle()
})

it('does nothing when the product offers no models', async () => {
  const f = setup({ models: [] })
  await f.menu.offerFirstModel()
  expect(f.showMessage).not.toHaveBeenCalled()
  expect(f.pull).not.toHaveBeenCalled()
  expect(labels(f.menu.template())).toEqual(['separator', STOPPED_LABEL, RESTART_LABEL, 'separator', INTERNET_LABEL])
})
