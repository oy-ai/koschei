import { delimiter, join } from 'node:path'
import { expect, it } from 'vitest'
import { desktopNodeEnvironment, desktopNodeExecutable } from '../src/node-environment.ts'

it('keeps private Desktop launchers out of the Host environment inherited by PTC', () => {
  const environment = { PATH: '/user/bin', HOME: '/user' }
  expect(desktopNodeEnvironment('/desktop/electron', undefined, environment)).toEqual({
    ...environment, ELECTRON_RUN_AS_NODE: '1',
  })
  expect(environment).toEqual({ PATH: '/user/bin', HOME: '/user' })
})

it('provides private launchers only to package installation processes', () => {
  expect(desktopNodeEnvironment('/desktop/electron', '/desktop/bin', { PATH: '/user/bin' })).toEqual({
    ELECTRON_RUN_AS_NODE: '1',
    DSH_DESKTOP_NODE_EXECUTABLE: '/desktop/electron',
    PATH: `/desktop/bin${delimiter}/user/bin`,
  })
})

it('runs plugins in the Plugin helper only in the packaged macOS application', () => {
  const executable = join('/Applications', 'Koschei.app', 'Contents', 'MacOS', 'Koschei')
  expect(desktopNodeExecutable(executable, 'darwin', true)).toBe(join('/Applications', 'Koschei.app', 'Contents',
    'Frameworks', 'Koschei Helper (Plugin).app', 'Contents', 'MacOS', 'Koschei Helper (Plugin)'))
  expect(desktopNodeExecutable(executable, 'darwin', false)).toBe(executable)
  expect(desktopNodeExecutable(executable, 'win32', true)).toBe(executable)
})
