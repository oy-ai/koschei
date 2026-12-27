/**
 * The Models menu: choose, download and switch the local model served by the konyok sidecar.
 * Downloads start only from a click here, after a confirmation that names the source; nothing downloads at startup.
 */

import type { MenuItemConstructorOptions, MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import type { KonyokSidecar } from './konyok-sidecar.ts'
import type { ProductModel } from './product.ts'

/** Native services the menu needs from the main process. */
export interface KonyokMenuHost {
  readonly sidecar: KonyokSidecar
  readonly models: readonly ProductModel[]
  readonly defaultModel: string
  /** Memory of this computer in GB. */
  readonly memoryGb: number
  /** Rebuild the application menu after a state change. */
  readonly refresh: () => void
  readonly showMessage: (options: MessageBoxOptions) => Promise<MessageBoxReturnValue>
  /** Taskbar or Dock progress, 0..1, or -1 to clear. */
  readonly progress: (fraction: number) => void
  readonly internetTools: () => boolean
  readonly setInternetTools: (enabled: boolean) => Promise<void>
}

/** Menu state and actions. */
export interface KonyokMenu {
  /** @returns the top-level Models menu. */
  template(): MenuItemConstructorOptions
  /** Reload the cached-model list. */
  reload(): Promise<void>
  /** Offer a first download when no offered model is cached. */
  offerFirstModel(): Promise<void>
  /** Cancel a running download. */
  dispose(): void
}

/**
 * @param host - Sidecar, product model list and native services.
 * @returns The menu controller.
 */
export function installKonyokMenu(host: KonyokMenuHost): KonyokMenu {
  let cached = new Set<string>()
  let pulling: { ref: string; percent: number; abort: AbortController } | undefined
  let switching = false

  const reload = async (): Promise<void> => {
    cached = new Set((await host.sidecar.list()).filter(model => model.intact).map(model => model.ref))
    host.refresh()
  }

  const needs = (model: ProductModel): string => `${model.name}: ${model.downloadGb} GB to download, needs ${model.memoryGb} GB of memory.`

  const activate = async (ref: string): Promise<void> => {
    switching = true
    host.refresh()
    try {
      host.sidecar.select(ref)
      await host.sidecar.restart()
    } finally {
      switching = false
      host.refresh()
    }
  }

  const download = async (model: ProductModel, confirmed = false): Promise<void> => {
    if (pulling !== undefined) return
    const answer = confirmed ? { response: 0 } : await host.showMessage({ type: 'question', title: 'Download model',
      message: `Download ${model.name}?`,
      detail: `${needs(model)} This computer has ${host.memoryGb} GB.`
        + (model.memoryGb > host.memoryGb ? ' The model is too large for this computer; choose a smaller one.' : '')
        + ' The model is downloaded from huggingface.co. This is the only time the app uses the internet; '
        + 'everything you write stays on this computer.',
      buttons: ['Download', 'Cancel'], defaultId: 0, cancelId: 1 })
    if (answer.response !== 0) return
    const abort = new AbortController()
    pulling = { ref: model.ref, percent: 0, abort }
    host.refresh()
    let lastRefresh = 0
    try {
      await host.sidecar.pull(model.ref, (line) => {
        const match = /(\d+(?:\.\d+)?)%/u.exec(line)
        if (match === null || pulling === undefined) return
        pulling.percent = Number(match[1])
        host.progress(pulling.percent / 100)
        if (Date.now() - lastRefresh > 1000) { lastRefresh = Date.now(); host.refresh() }
      }, abort.signal)
      pulling = undefined
      host.progress(-1)
      await reload()
      await activate(model.ref)
    } catch (error) {
      const cancelled = abort.signal.aborted
      pulling = undefined
      host.progress(-1)
      host.refresh()
      if (!cancelled) {
        await host.showMessage({ type: 'error', title: 'Download model', message: `${model.name} could not be downloaded.`,
          detail: error instanceof Error ? error.message : String(error), buttons: ['OK'] })
      }
    }
  }

  const choose = (model: ProductModel): void => {
    const action = cached.has(model.ref) ? activate(model.ref) : download(model)
    void action.catch((error: unknown) => { console.error('konyok menu:', error) })
  }

  return {
    reload,
    template() {
      const selected = host.sidecar.selectedModel()
      const status = pulling !== undefined
        ? `Downloading… ${pulling.percent.toFixed(0)}%`
        : switching ? 'Switching model…' : host.sidecar.running ? 'Local engine running' : 'Local engine stopped'
      return { label: 'Models', submenu: [
        ...host.models.map((model): MenuItemConstructorOptions => ({
          label: cached.has(model.ref) ? model.name : `${model.name} — download`,
          type: 'checkbox',
          checked: selected === model.ref && cached.has(model.ref),
          enabled: pulling === undefined && !switching,
          click: () => { choose(model) },
        })),
        { type: 'separator' },
        { label: status, enabled: false },
        ...pulling === undefined ? [] : [{ label: 'Cancel download', click: () => { pulling?.abort.abort() } }],
        { label: 'Restart local engine', enabled: pulling === undefined && !switching, click: () => {
          void host.sidecar.restart().catch((error: unknown) => { console.error('konyok restart:', error) }).finally(host.refresh)
        } },
        { type: 'separator' },
        { label: 'Allow internet tools (web fetch, plugin install)…', type: 'checkbox', checked: host.internetTools(),
          click: () => { void host.setInternetTools(!host.internetTools()).finally(host.refresh) } },
      ] }
    },
    async offerFirstModel() {
      if (host.models.some(model => cached.has(model.ref)) || pulling !== undefined) return
      const fitting = host.models.filter(model => model.memoryGb <= host.memoryGb)
      const small = host.models.at(-1)
      const recommended = fitting.find(model => model.ref === host.defaultModel) ?? fitting[0] ?? small
      if (recommended === undefined || small === undefined) return
      const choices = recommended === small ? [small] : [recommended, small]
      const answer = await host.showMessage({ type: 'info', title: 'Choose a local model',
        message: 'No local model is installed yet.',
        detail: `This computer has ${host.memoryGb} GB of memory. The best model for it is ${recommended.name}.\n\n`
          + `${host.models.map(needs).join('\n')}\n\n`
          + 'Models are downloaded from huggingface.co; this is the only time the app uses the internet. '
          + 'All models are in the Models menu.',
        buttons: [...choices.map(model => model.name), 'Later'], defaultId: 0, cancelId: choices.length })
      const picked = choices[answer.response]
      if (picked !== undefined) await download(picked, true)
    },
    dispose() { pulling?.abort.abort() },
  }
}
