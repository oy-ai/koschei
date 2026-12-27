/** Electron Node-mode startup, with private shell launchers scoped to package installation. */

import { basename, delimiter, join } from 'node:path'

/**
 * Select the executable that runs the Host, its plugins and package scripts in Node mode. The packaged macOS application
 * uses its Plugin helper, the only Electron program signed to load native code from other developers.
 * @param executable - Electron executable running the application.
 * @param platform - Platform the application runs on.
 * @param packaged - Whether the application runs from its installed bundle.
 * @returns Absolute executable for Node-mode child processes.
 */
export function desktopNodeExecutable(executable: string, platform: NodeJS.Platform, packaged: boolean): string {
  if (platform !== 'darwin' || !packaged) return executable
  const helper = `${basename(executable)} Helper (Plugin)`
  return join(executable, '..', '..', 'Frameworks', `${helper}.app`, 'Contents', 'MacOS', helper)
}

/**
 * Select Electron's Node mode and the shell launcher used by package scripts.
 * @param executable - Electron executable running the application.
 * @param bin - Directory containing the node shell launcher.
 * @param environment - Caller environment preserved for plugin execution.
 * @returns Environment for a Node-mode child process.
 */
export function desktopNodeEnvironment(executable: string, bin: string | undefined, environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...environment,
    ELECTRON_RUN_AS_NODE: '1',
    ...(bin === undefined ? {} : { DSH_DESKTOP_NODE_EXECUTABLE: executable, PATH: `${bin}${delimiter}${environment.PATH ?? ''}` }),
  }
}
