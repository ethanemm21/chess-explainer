import { vi } from 'vitest'
import { sampleArchives, sampleMonths } from './fixtures'

/** Answers requests from the sample data. Returns the list of URLs asked for. */
export function mockChessCom(): string[] {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    const body = url.endsWith('/whiteplayer/games/archives') ? sampleArchives : sampleMonths[url]
    return body ? Response.json(body) : Response.json({ code: 0 }, { status: 404 })
  })
  return calls
}
