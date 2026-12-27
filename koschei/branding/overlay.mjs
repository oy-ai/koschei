/**
 * Koschei brand overlay: rewrite user-visible upstream "DeepSeek Harness" / "DSH" branding in BUILD OUTPUT, so the
 * upstream sources stay untouched and upstream merges stay conflict-free. Data lives in brand.json beside this file;
 * docs/BRANDING.md explains the layers. Idempotent: running it twice changes nothing the second time.
 *
 *   applyBrandOverlay(root, { include })  rewrite text files under root (only paths starting with an `include` prefix;
 *                                         every path when include is omitted), then the `scoped` rules and `assets`
 *   findBrandLeaks(files)                 gate: list (path, line) pairs that still show a gated pattern
 *   checkPackagedApp(resourcesDir, plist) gate over a packaged app: app.asar text files, runtime/cli, Info.plist
 *
 * CLI: node koschei/branding/overlay.mjs apply <root> [include-prefix...]
 *      node koschei/branding/overlay.mjs check <Koschei.app>
 */

import { createRequire } from 'node:module'
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const BRAND = JSON.parse(readFileSync(join(HERE, 'brand.json'), 'utf8'))
const TEXT = /\.(?:[cm]?[jt]sx?|json|html|css|webmanifest|ya?ml|md|txt|svg)$/u
const MAX_BYTES = 32 * 1024 * 1024
const GATE_PATTERNS = BRAND.gate.patterns.map(pattern => new RegExp(pattern, 'u'))
const ALLOW = BRAND.gate.allowFiles.map(pattern => new RegExp(pattern, 'u'))

/**
 * Rewrite one text body with the global rules, keeping the allowlisted credit lines byte-identical.
 * @param {string} text - File contents.
 * @returns {string} Rebranded contents.
 */
export function rebrandText(text) {
  const kept = []
  let out = text
  BRAND.keep.forEach((line, index) => {
    if (!out.includes(line)) return
    kept.push([`\u0000KOSCHEI_KEEP_${index}\u0000`, line])
    out = out.replaceAll(line, `\u0000KOSCHEI_KEEP_${index}\u0000`)
  })
  for (const [from, to] of BRAND.replace) out = out.replaceAll(from, to)
  for (const [pattern, to] of BRAND.regex) out = out.replace(new RegExp(pattern, 'gu'), to)
  for (const [token, line] of kept) out = out.replaceAll(token, line)
  return out
}

/** @param {string} root @returns {Generator<string>} repository-style relative paths of regular files under root */
function* walk(root, directory = root) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) yield* walk(root, path)
    else if (entry.isFile()) yield relative(root, path).split(sep).join('/')
  }
}

/** @param {string} path - Relative path. @returns {boolean} whether the gate and overlay leave this file alone */
const allowed = path => ALLOW.some(pattern => pattern.test(path))

/**
 * Apply the overlay to a build-output tree.
 * @param {string} root - Tree root (the prepared dsh runtime, apps/desktop/lib, or the runtime directory).
 * @param {{ include?: string[] }} [options] - Relative path prefixes to rewrite with the global rules.
 * @returns {{ files: number, assets: number }} Count of rewritten text files and replaced assets.
 */
export function applyBrandOverlay(root, options = {}) {
  let files = 0
  let assets = 0
  const include = options.include
  if (!existsSync(root)) return { files, assets }
  for (const path of include?.length === 0 ? [] : walk(root)) {
    if (!TEXT.test(path) || allowed(path)) continue
    if (include !== undefined && !include.some(prefix => path.startsWith(prefix))) continue
    const absolute = join(root, path)
    if (statSync(absolute).size > MAX_BYTES) continue
    const text = readFileSync(absolute, 'utf8')
    const next = rebrandText(text)
    if (next !== text) { writeFileSync(absolute, next); files++ }
  }
  for (const rule of BRAND.scoped) {
    const absolute = join(root, rule.path)
    if (!existsSync(absolute)) continue
    const text = readFileSync(absolute, 'utf8')
    let next = text
    for (const [from, to] of rule.replace) next = next.replaceAll(from, to)
    next = rebrandText(next)
    if (next !== text) { writeFileSync(absolute, next); files++ }
  }
  for (const [target, source] of BRAND.assets) {
    const absolute = join(root, target)
    if (!existsSync(absolute)) continue
    const replacement = join(HERE, source)
    if (!readFileSync(absolute).equals(readFileSync(replacement))) { copyFileSync(replacement, absolute); assets++ }
  }
  return { files, assets }
}

/**
 * Gate over text bodies.
 * @param {Iterable<[string, string]>} files - (relative path, contents) pairs.
 * @returns {string[]} `path:line: text` for every remaining gated occurrence outside the allowlist.
 */
export function findBrandLeaks(files) {
  const leaks = []
  for (const [path, text] of files) {
    if (allowed(path)) continue
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      let probe = line
      for (const kept of BRAND.keep) probe = probe.replaceAll(kept, '')
      if (GATE_PATTERNS.some(pattern => pattern.test(probe))) {
        leaks.push(`${path}:${index + 1}: ${line.trim().slice(0, 160)}`)
      }
    })
  }
  return leaks
}

/**
 * Load @electron/asar through electron-builder's own dependency tree.
 * @returns {Promise<typeof import('@electron/asar')>} The asar module.
 */
async function loadAsar() {
  const desktop = createRequire(join(HERE, '..', '..', 'apps', 'desktop', 'package.json'))
  const builder = createRequire(desktop.resolve('app-builder-lib/package.json'))
  return import(builder.resolve('@electron/asar'))
}

/**
 * Gate over a packaged application: every text file the app reads from app.asar (the shell, the bundled runtime's
 * own @deepseek-ai packages and the web UI), the terminal launcher, and Info.plist.
 * @param {string} resourcesDir - Contents/Resources (macOS) or resources (Windows).
 * @param {string | undefined} infoPlist - Contents/Info.plist on macOS.
 * @returns {Promise<string[]>} Leaks; empty when the bundle is clean.
 */
export async function checkPackagedApp(resourcesDir, infoPlist) {
  const asar = await loadAsar()
  const archive = join(resourcesDir, 'app.asar')
  const unpacked = `${archive}.unpacked`
  // Hook fixtures without a packaged archive have nothing to check.
  if (!existsSync(archive)) return []
  const scoped = path => path.startsWith('lib/') || path.startsWith('renderer/') || path === 'package.json'
    || path.startsWith('dsh/node_modules/@deepseek-ai/') || path === 'dsh/package.json'
  const files = []
  for (const entry of asar.listPackage(archive, { isPack: false })) {
    const path = entry.replace(/^[/\\]/u, '').split(sep).join('/')
    if (!scoped(path) || !TEXT.test(path) || allowed(path)) continue
    let body
    try { body = asar.extractFile(archive, path) } catch {
      const onDisk = join(unpacked, path)
      if (!existsSync(onDisk) || !statSync(onDisk).isFile()) continue
      body = readFileSync(onDisk)
    }
    if (body.byteLength > MAX_BYTES) continue
    files.push([`app.asar/${path}`, body.toString('utf8')])
  }
  for (const name of ['dsh', 'dsh.cmd']) {
    const launcher = join(resourcesDir, 'runtime', 'cli', 'bin', name)
    if (existsSync(launcher)) files.push([`runtime/cli/bin/${name}`, readFileSync(launcher, 'utf8')])
  }
  if (infoPlist !== undefined && existsSync(infoPlist)) files.push(['Info.plist', readFileSync(infoPlist, 'utf8')])
  return findBrandLeaks(files)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, target, ...rest] = process.argv.slice(2)
  if (command === 'apply' && target !== undefined) {
    console.log(JSON.stringify(applyBrandOverlay(target, rest.length === 0 ? {} : { include: rest })))
  } else if (command === 'check' && target !== undefined) {
    const leaks = await checkPackagedApp(join(target, 'Contents', 'Resources'), join(target, 'Contents', 'Info.plist'))
    for (const leak of leaks) console.log(leak)
    console.log(`brand gate: ${leaks.length === 0 ? 'PASS' : `FAIL (${leaks.length})`}`)
    process.exitCode = leaks.length === 0 ? 0 : 1
  } else {
    console.error('usage: overlay.mjs apply <root> [include-prefix...] | check <Koschei.app>')
    process.exitCode = 2
  }
}
