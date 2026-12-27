/** Bytecode location of the bundled Python, whose own directory belongs to the signed macOS application. */

import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Send Python bytecode to the user's cache directory: a file written into the application bundle breaks its signature.
 * @param environment - Host environment inherited by commands; an existing choice of the user stays.
 * @param platform - Platform the application runs on.
 */
export function keepPythonCacheOutsideApplication(environment: NodeJS.ProcessEnv, platform: NodeJS.Platform): void {
  if (platform !== 'darwin') return
  environment.PYTHONPYCACHEPREFIX ??= join(homedir(), 'Library', 'Caches', 'Koschei', 'python')
}
