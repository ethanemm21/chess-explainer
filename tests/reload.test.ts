import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const script = /<script>([^]*?)<\/script>/.exec(readFileSync('index.html', 'utf8'))![1]!

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** Runs the script from index.html on a pretend page. */
function openPage(answer: () => Promise<{ ok: boolean }>, saved = new Map<string, string>()) {
  const listeners = new Map<string, (event: unknown) => void>()
  const reload = vi.fn()
  const page = {
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
    fetch: answer,
    location: { reload },
    sessionStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  }
  new Function(...Object.keys(page), script)(...Object.values(page))
  const fail = async (type: string, event: unknown = {}) => {
    listeners.get(type)!(event)
    await vi.advanceTimersByTimeAsync(3000)
  }
  return { fail, reload, saved }
}
const online = async () => ({ ok: true })

it.each([
  ['an opening', 'vite:preloadError', {}],
  ['the app itself', 'error', { target: { tagName: 'SCRIPT' } }],
])('reloads when the file of %s is gone', async (_, type, event) => {
  const { fail, reload } = openPage(online)
  await fail(type, event)
  expect(reload).toHaveBeenCalledOnce()
})

it('reloads at most once a minute, also after the reload', async () => {
  const { fail, saved } = openPage(online)
  await fail('vite:preloadError')
  const again = openPage(online, saved)
  await again.fail('vite:preloadError')
  expect(again.reload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(60_000)
  await again.fail('vite:preloadError')
  expect(again.reload).toHaveBeenCalledOnce()
})

it('leaves the page alone when offline, or when the error is something else', async () => {
  const offline = openPage(() => Promise.reject(new TypeError('Failed to fetch')))
  await offline.fail('vite:preloadError')
  expect(offline.reload).not.toHaveBeenCalled()
  const { fail, reload } = openPage(online)
  await fail('error', { target: {} })
  expect(reload).not.toHaveBeenCalled()
})
