import { ENGINE_VERSION } from '../engine/store'
import type { OpeningData } from './data'

const files = import.meta.glob<OpeningData>('./data/*.json', { import: 'default' })

/** Loads one opening's lines. Each is a separate file, so only the one you open is downloaded. */
export async function loadOpening(slug: string): Promise<OpeningData> {
  const data = await files[`./data/${slug}.json`]!()
  return data.engine === ENGINE_VERSION ? data : { ...data, searches: {} }
}
