// Fetch (or load from cache) one or more judgments and print their Court paragraphs.
// Usage: npm run corpus:fetch -- <path|neutral citation> [...] [--reparse] [--quiet]
//   e.g. npm run corpus:fetch -- "2026 INSC 947"
import { openDb } from '../src/corpus/db.js'
import { loadJudgment } from '../src/corpus/judgments.js'
import { normaliseCitation } from '../src/corpus/normalise.js'

const args = process.argv.slice(2)
const reparse = args.includes('--reparse')
const quiet = args.includes('--quiet')
const db = openDb()

for (const arg of args.filter(a => !a.startsWith('--'))) {
  let path = arg
  if (!/^\d{4}_\d+_\d+_\d+$/.test(arg)) {
    const hit = db.prepare(`SELECT path FROM citations WHERE norm = ?`).all(normaliseCitation(arg)) as { path: string }[]
    if (hit.length !== 1) { console.log(`${arg}: ${hit.length} matches in the citations table`); continue }
    path = hit[0].path
  }
  const { row, paras, cached } = await loadJudgment(db, path, { reparse })
  const judgment = paras.filter(p => p.section === 'judgment')
  console.log(`\n${row.title} | ${row.neutral_citation ?? '-'} | ${row.scr_citation ?? '-'} | ${row.decision_date}`)
  console.log(`${cached ? 'cached' : 'fetched'}: ${judgment.length} Court paragraphs, ${paras.length - judgment.length} other entries`)
  if (!quiet) for (const p of judgment) console.log(`  [${p.number}] (p.${p.page}) ${p.text.slice(0, 160)}${p.text.length > 160 ? '…' : ''}`)
}
