// Download the structured metadata (one small parquet file per year) and cache it.
// Already-downloaded years are skipped, except the last year, which is refreshed
// with --refresh-latest because new judgments keep being added to it.
// Usage: npm run corpus:metadata [-- --refresh-latest]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FIRST_YEAR, LAST_YEAR, METADATA_DIR, metadataUrl } from '../src/corpus/config.js'

const refreshLatest = process.argv.includes('--refresh-latest')
mkdirSync(METADATA_DIR, { recursive: true })

let downloaded = 0, skipped = 0, missing = 0, bytes = 0
for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
  const file = path.join(METADATA_DIR, `year=${year}.parquet`)
  if (existsSync(file) && !(refreshLatest && year === LAST_YEAR)) { skipped++; continue }
  const res = await fetch(metadataUrl(year))
  if (res.status === 404 || res.status === 403) { missing++; continue }
  if (!res.ok) throw new Error(`year ${year}: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(file, buf)
  downloaded++; bytes += buf.length
  // Be polite to the shared bucket: one request at a time, small pause.
  await new Promise(r => setTimeout(r, 150))
}
console.log(`metadata: ${downloaded} downloaded (${(bytes / 1e6).toFixed(1)} MB), ${skipped} cached, ${missing} years not in bucket`)
