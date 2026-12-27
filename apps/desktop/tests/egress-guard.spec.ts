import type { Session } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { RENDERER_MEDIA_CSP, installEgressGuard, isLoopbackUrl } from '../src/egress-guard.ts'

type RequestListener = (details: { url: string }, callback: (response: { cancel?: boolean }) => void) => void

function fixture() {
  const setSpellCheckerEnabled = vi.fn()
  const setSpellCheckerDictionaryDownloadURL = vi.fn()
  const onBeforeRequest = vi.fn<(filter: { urls: string[] }, listener: RequestListener) => void>()
  const session = {
    setSpellCheckerEnabled,
    setSpellCheckerDictionaryDownloadURL,
    webRequest: { onBeforeRequest },
  } as unknown as Session
  const send = (url: string) => {
    const callback = vi.fn<(response: { cancel?: boolean }) => void>()
    onBeforeRequest.mock.calls[0]![1]({ url }, callback)
    return callback
  }
  return { session, setSpellCheckerEnabled, setSpellCheckerDictionaryDownloadURL, onBeforeRequest, send }
}

afterEach(() => { vi.restoreAllMocks() })

it.each([
  ['http://127.0.0.1:8080/chat', true],
  ['http://localhost:3000/avatar.png', true],
  ['ws://127.0.0.1:9090/socket', true],
  ['http://[::1]:8080/stream', true],
  ['https://example.com/image.png', false],
  ['https://127.0.0.1.example.com/image.png', false],
  ['http://192.168.0.10/router', false],
  ['data:text/plain,hello', false],
  ['blob:https://example.com/8f2a1c', false],
  ['devtools://devtools/bundled/inspector.html', false],
  ['file:///Applications/Koschei.app/index.html', false],
  ['not a url', false],
  ['', false],
] as const)('isLoopbackUrl reports %s as loopback: %s', (url, expected) => {
  expect(isLoopbackUrl(url)).toBe(expected)
})

it('limits renderer images and media to self, inline and loopback sources', () => {
  const allowed = "'self' data: blob: dsh-app: http://127.0.0.1:* http://localhost:*"
  expect(RENDERER_MEDIA_CSP).toContain(`img-src ${allowed}`)
  expect(RENDERER_MEDIA_CSP).toContain(`media-src ${allowed}`)
  expect(RENDERER_MEDIA_CSP.split('; ').map(directive => directive.split(' ')[0])).toEqual(['img-src', 'media-src'])
})

it('turns off spellchecker downloads and registers the loopback-only request filter', () => {
  const f = fixture()
  installEgressGuard(f.session, vi.fn())
  expect(f.setSpellCheckerEnabled).toHaveBeenCalledWith(false)
  expect(f.setSpellCheckerDictionaryDownloadURL).toHaveBeenCalledWith('http://127.0.0.1:9/')
  expect(f.onBeforeRequest).toHaveBeenCalledWith({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, expect.any(Function))
})

it('passes loopback requests through and cancels every remote host, reporting it', () => {
  const f = fixture()
  const blocked = vi.fn()
  installEgressGuard(f.session, blocked)
  expect(f.send('http://127.0.0.1:8080/chat')).toHaveBeenCalledWith({})
  expect(f.send('http://[::1]:9000/socket')).toHaveBeenCalledWith({})
  expect(f.send('https://example.com/image.png')).toHaveBeenCalledWith({ cancel: true })
  expect(blocked).toHaveBeenNthCalledWith(1, 'example.com')
  expect(f.send('http://192.168.0.10:8080/router')).toHaveBeenCalledWith({ cancel: true })
  expect(blocked).toHaveBeenNthCalledWith(2, '192.168.0.10:8080')
  expect(blocked).toHaveBeenCalledTimes(2)
})

it('reports the placeholder host and cancels an unparsable request URL', () => {
  const f = fixture()
  const blocked = vi.fn()
  installEgressGuard(f.session, blocked)
  expect(f.send('not a url')).toHaveBeenCalledWith({ cancel: true })
  expect(blocked).toHaveBeenCalledExactlyOnceWith('invalid-url')
})

it('warns with the blocked host when no reporter is installed', () => {
  const f = fixture()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  installEgressGuard(f.session)
  f.send('https://example.com/image.png')
  expect(warn).toHaveBeenCalledExactlyOnceWith('egress guard: blocked example.com')
})
