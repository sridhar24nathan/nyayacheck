// Print full Court paragraphs, for reading while building the gold set.
// Usage: tsx scripts/show-paras.ts <path> <n> [n...]   |   tsx scripts/show-paras.ts <path> --grep "<FTS query>"
import { openDb } from '../src/corpus/db.js'
const [path, ...rest] = process.argv.slice(2)
const db = openDb()
if (rest[0] === '--grep') {
  const rows = db.prepare(`SELECT p.number, substr(p.text, 1, 260) t FROM paragraphs_fts f JOIN paragraphs p ON p.path=f.path AND p.seq=f.seq
    WHERE paragraphs_fts MATCH ? AND f.path = ? AND p.section='judgment' ORDER BY rank LIMIT 8`).all(rest[1], path) as { number: string; t: string }[]
  for (const r of rows) console.log(`[${r.number}] ${r.t}`)
} else {
  for (const n of rest) {
    const r = db.prepare(`SELECT number, label, page, text FROM paragraphs WHERE path=? AND section='judgment' AND number=?`).all(path, n) as { number: string; label: string; page: number; text: string }[]
    for (const p of r) console.log(`\n[${p.number}] (p.${p.page}${p.label ? ', ' + p.label : ''})\n${p.text}`)
  }
}
