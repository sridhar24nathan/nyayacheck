// Build the judgments + citations tables from the cached metadata parquet files.
// Safe to re-run: rows are upserted. Paragraph data from fetched judgments is kept.
// Usage: npm run corpus:index
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parquetReadObjects } from 'hyparquet'
import { METADATA_DIR } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { indexMetadataRows, type MetadataRow } from '../src/corpus/indexer.js'

const db = openDb()
const files = readdirSync(METADATA_DIR).filter(f => f.endsWith('.parquet')).sort()
let total = 0
for (const f of files) {
  const buf = readFileSync(path.join(METADATA_DIR, f))
  const file = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
  const rows = (await parquetReadObjects({
    file,
    columns: ['title', 'petitioner', 'respondent', 'description', 'judge', 'citation', 'case_id',
      'decision_date', 'disposal_nature', 'path', 'nc_display', 'year'],
  })) as MetadataRow[]
  total += indexMetadataRows(db, rows)
}
const stats = db.prepare(`SELECT COUNT(*) n,
  SUM(neutral_citation IS NOT NULL AND neutral_citation <> '') with_nc,
  SUM(scr_citation IS NOT NULL AND scr_citation <> '') with_scr,
  MIN(year) min_y, MAX(year) max_y FROM judgments`).get()
console.log(`indexed ${total} rows from ${files.length} files`, stats)
