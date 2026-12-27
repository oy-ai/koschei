/** Shell-owned settings of this fork, stored as `<userData>/koschei-settings.json`. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Persisted shell settings. */
export interface KoscheiSettings {
  /** Whether the Host may use web_fetch and install plugins from npm. */
  readonly internetTools: boolean
}

/**
 * @param userData - Electron userData directory.
 * @param defaults - Values for a missing or unreadable file.
 * @returns The stored settings.
 */
export function readKoscheiSettings(userData: string, defaults: KoscheiSettings): KoscheiSettings {
  const file = join(userData, 'koschei-settings.json')
  if (!existsSync(file)) return defaults
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<KoscheiSettings>
    return { internetTools: typeof parsed.internetTools === 'boolean' ? parsed.internetTools : defaults.internetTools }
  } catch (_error) { /* unreadable settings fall back to the defaults */ return defaults }
}

/**
 * @param userData - Electron userData directory.
 * @param settings - Settings to store.
 */
export function writeKoscheiSettings(userData: string, settings: KoscheiSettings): void {
  writeFileSync(join(userData, 'koschei-settings.json'), `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 })
}
