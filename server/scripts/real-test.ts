// Offline stages on real documents in data/real-tests/: text, citations found, judgment matching.
// No model calls. Writes a JSON summary per document to data/real-tests/out/ (git-ignored).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DATA_DIR, DB_PATH } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { findMentions } from '../src/extract/mentions.js'
import { resolve } from '../src/resolve/resolve.js'
import { fileToText, MAX_TEXT_CHARS } from '../src/upload.js'
import { prepareText } from '../src/extract/clean.js'

const dir = path.join(DATA_DIR, 'real-tests')
const out = path.join(dir, 'out'); mkdirSync(out, { recursive: true })
const db = openDb(DB_PATH)
for (const f of readdirSync(dir).filter(f => /\.(pdf|docx|txt)$/i.test(f))) {
  const text = prepareText(await fileToText({ originalname: f, mimetype: '', buffer: readFileSync(path.join(dir, f)) }))
  const mentions = findMentions(text)
  const rows = mentions.map(m => ({ text: m.text.replace(/\s+/g, ' '), at: m.start, res: resolve(db, m) }))
  const by = (s: string) => rows.filter(r => r.res.status === s).length
  console.log(`\n=== ${f.slice(0, 60)}\n chars ${text.length} (limit ${MAX_TEXT_CHARS}) · mentions ${mentions.length} · FOUND ${by('FOUND')} · NOT_FOUND ${by('NOT_FOUND')} · AMBIGUOUS ${by('AMBIGUOUS')} · OUTSIDE ${by('OUTSIDE')}`)
  writeFileSync(path.join(out, f + '.json'), JSON.stringify({ chars: text.length, rows }, null, 1))
  writeFileSync(path.join(out, f + '.txt'), text)
}
