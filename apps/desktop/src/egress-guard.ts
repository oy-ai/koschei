/**
 * Renderer egress guard: Chromium sessions of this application may reach only loopback hosts.
 * Remote images in chat markdown, link previews and any other renderer-initiated request to a non-loopback host
 * are cancelled before a socket opens; links still open in the system browser through `shell.openExternal`.
 */

import type { Session } from 'electron'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

/**
 * @param url - Request URL.
 * @returns whether the URL names a loopback host.
 */
export function isLoopbackUrl(url: string): boolean {
  try { return LOOPBACK_HOSTS.has(new URL(url).hostname) }
  catch (_error) { /* unparsable URL: not loopback */ return false }
}

/** Content-Security-Policy that limits images and media to the application and loopback. */
export const RENDERER_MEDIA_CSP = "img-src 'self' data: blob: dsh-app: http://127.0.0.1:* http://localhost:*; "
  + "media-src 'self' data: blob: dsh-app: http://127.0.0.1:* http://localhost:*"

/**
 * Cancel every non-loopback http(s)/ws(s) request of one session and turn off its spellchecker downloads.
 * @param target - Electron session.
 * @param blocked - Receives the host of each cancelled request.
 */
export function installEgressGuard(target: Session, blocked: (host: string) => void = (host) => { console.warn(`egress guard: blocked ${host}`) }): void {
  target.setSpellCheckerEnabled(false)
  target.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/')
  target.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
    if (isLoopbackUrl(details.url)) { callback({}); return }
    let host = 'invalid-url'
    try { host = new URL(details.url).host }
    catch (_error) { /* keep the placeholder for an unparsable URL */ }
    blocked(host)
    callback({ cancel: true })
  })
}
