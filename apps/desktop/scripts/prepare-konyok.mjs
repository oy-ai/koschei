/**
 * Stage the konyok inference server for packaging: verify the pinned release archive against konyok.lock.json,
 * extract it into .desktop-build/konyok, and add serve.toml.tmpl. electron-builder ships that directory as
 * Contents/Resources/konyok.
 *
 * Usage: node scripts/prepare-konyok.mjs <archive.tar.gz> [target]   (target defaults to mac-arm64)
 * The archive is the konyok release that konyok.lock.json pins (github.com/oy-ai/konyok/releases), or a local
 * konyok build packed the same way (then pass --no-verify; see "Build from source" in the README).
 */

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, mkdirSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2).filter(arg => arg !== '--no-verify')
const verify = !process.argv.includes('--no-verify')
const [archive, target = 'mac-arm64'] = args
if (archive === undefined) throw new Error('usage: prepare-konyok.mjs <archive.tar.gz> [target] [--no-verify]')
const lock = JSON.parse(readFileSync(join(root, 'konyok.lock.json'), 'utf8'))
const pinned = lock.targets[target]
if (pinned === undefined) throw new Error(`prepare-konyok: no pinned konyok for ${target}`)
if (verify) {
  const digest = createHash('sha256').update(readFileSync(archive)).digest('hex')
  if (digest !== pinned.sha256) throw new Error(`prepare-konyok: ${archive} has sha256 ${digest}, konyok.lock.json pins ${pinned.sha256}`)
}
const destination = join(root, '.desktop-build', 'konyok')
// A fresh checkout has no .desktop-build yet; mkdtemp needs its parent.
mkdirSync(join(root, '.desktop-build'), { recursive: true })
const staging = mkdtempSync(join(root, '.desktop-build', 'konyok-staging-'))
try {
  execFileSync('tar', ['-xzf', archive, '-C', staging])
  const [top] = readdirSync(staging)
  if (top === undefined || !existsSync(join(staging, top, 'konyok'))) throw new Error('prepare-konyok: archive has no konyok executable')
  for (const notice of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES']) {
    if (!existsSync(join(staging, top, notice))) throw new Error(`prepare-konyok: archive lacks ${notice}`)
  }
  copyFileSync(join(root, 'resources', 'konyok', 'serve.toml.tmpl'), join(staging, top, 'serve.toml.tmpl'))
  rmSync(destination, { recursive: true, force: true })
  mkdirSync(join(root, '.desktop-build'), { recursive: true })
  renameSync(join(staging, top), destination)
  execFileSync('chmod', ['-R', 'u+rwX,go+rX', destination])
  console.info(`prepare-konyok: ${execFileSync(join(destination, 'konyok'), ['--version']).toString().trim()} -> ${destination}`)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
