import { homedir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { keepPythonCacheOutsideApplication } from '../src/python-cache.ts'

it('moves Python bytecode out of the signed macOS application and keeps a choice of the user', () => {
  const mac: NodeJS.ProcessEnv = {}
  keepPythonCacheOutsideApplication(mac, 'darwin')
  expect(mac.PYTHONPYCACHEPREFIX).toBe(join(homedir(), 'Library', 'Caches', 'Koschei', 'python'))
  const chosen: NodeJS.ProcessEnv = { PYTHONPYCACHEPREFIX: '/elsewhere' }
  keepPythonCacheOutsideApplication(chosen, 'darwin')
  expect(chosen.PYTHONPYCACHEPREFIX).toBe('/elsewhere')
  const windows: NodeJS.ProcessEnv = {}
  keepPythonCacheOutsideApplication(windows, 'win32')
  expect(windows).toEqual({})
})
