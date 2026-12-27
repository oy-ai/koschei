import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { readKoscheiSettings, writeKoscheiSettings } from '../src/koschei-settings.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function freshDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'koschei-settings-'))
  dirs.push(dir)
  return dir
}
function settingsFile(userData: string): string {
  return join(userData, 'koschei-settings.json')
}

it('returns the defaults when the settings file is missing', () => {
  expect(readKoscheiSettings(freshDir(), { internetTools: true })).toEqual({ internetTools: true })
  expect(readKoscheiSettings(freshDir(), { internetTools: false })).toEqual({ internetTools: false })
})

it('returns the defaults when the userData directory does not exist', () => {
  expect(readKoscheiSettings(join(freshDir(), 'absent'), { internetTools: true })).toEqual({ internetTools: true })
})

it('stores and reads the settings back with private file permissions', () => {
  const userData = freshDir()
  writeKoscheiSettings(userData, { internetTools: true })
  expect(readKoscheiSettings(userData, { internetTools: false })).toEqual({ internetTools: true })
  expect(readFileSync(settingsFile(userData), 'utf8')).toBe('{\n  "internetTools": true\n}\n')
  expect(statSync(settingsFile(userData)).mode & 0o777).toBe(0o600)
  writeKoscheiSettings(userData, { internetTools: false })
  expect(readKoscheiSettings(userData, { internetTools: true })).toEqual({ internetTools: false })
})

it('falls back to the defaults for a corrupt settings file', () => {
  const userData = freshDir()
  writeFileSync(settingsFile(userData), '{"internetTools": tru')
  expect(readKoscheiSettings(userData, { internetTools: true })).toEqual({ internetTools: true })
  expect(readKoscheiSettings(userData, { internetTools: false })).toEqual({ internetTools: false })
})

it('ignores unknown keys and non-boolean values', () => {
  const userData = freshDir()
  writeFileSync(settingsFile(userData), '{"internetTools": true, "legacy": 7}')
  expect(readKoscheiSettings(userData, { internetTools: false })).toEqual({ internetTools: true })
  writeFileSync(settingsFile(userData), '{"internetTools": "yes"}')
  expect(readKoscheiSettings(userData, { internetTools: false })).toEqual({ internetTools: false })
  writeFileSync(settingsFile(userData), '{}')
  expect(readKoscheiSettings(userData, { internetTools: true })).toEqual({ internetTools: true })
})
