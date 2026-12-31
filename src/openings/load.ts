import { ENGINE_VERSION } from '../engine/store'
import type { OffData, OpeningData } from './data'

const files = import.meta.glob<OpeningData>('./data/*.json', { import: 'default' })
const offFiles = import.meta.glob<OffData>('./data/off/*.json', { import: 'default' })

/** Loads one opening's lines. Each is a separate file, so only the one you open is downloaded. */
export async function loadOpening(slug: string): Promise<OpeningData> {
  const data = await files[`./data/${slug}.json`]!()
  return data.engine === ENGINE_VERSION ? data : { ...data, searches: {} }
}

/** What Stockfish said about the `off` lines. Only needed when someone opens or practices them. */
export async function loadOffSearches(slug: string): Promise<OffData['searches']> {
  const { engine, searches } = await offFiles[`./data/off/${slug}.json`]!()
  return engine === ENGINE_VERSION ? searches : {}
}
