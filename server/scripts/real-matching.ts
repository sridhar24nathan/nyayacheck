// Scores citation matching on real filings against eval/real-matching.json (hand-labelled).
// Offline: no model calls. Usage: npm run real:matching [-- --verbose]
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { DATA_DIR, DB_PATH } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { findMentions } from '../src/extract/mentions.js'
import { prepareText } from '../src/extract/clean.js'
import { resolve } from '../src/resolve/resolve.js'
import { fileToText } from '../src/upload.js'

const gold = JSON.parse(readFileSync(new URL('../../eval/real-matching.json', import.meta.url), 'utf8'))
const db = openDb(DB_PATH)
const verbose = process.argv.includes('--verbose')

/** Whitespace-normalised copy of `text`, with a map back to original offsets. */
function squash(text: string): { s: string; at: number[] } {
  let s = ''; const at: number[] = []
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) { if (s.endsWith(' ')) continue; s += ' ' } else s += text[i]
    at.push(i)
  }
  return { s, at }
}

const docs = new Map<string, { text: string; mentions: ReturnType<typeof findMentions> }>()
let right = 0, missing = 0, outsideLabelled = 0
const fails: string[] = []
for (const item of gold.items) {
  if (!docs.has(item.doc)) {
    const raw = await fileToText({ originalname: item.doc, mimetype: '', buffer: readFileSync(path.join(DATA_DIR, 'real-tests', item.doc)) })
    const text = prepareText(raw)
    docs.set(item.doc, { text, mentions: findMentions(text) })
  }
  const { text, mentions } = docs.get(item.doc)!
  const { s, at } = squash(text)
  const pos = s.indexOf(item.anchor.replace(/\s+/g, ' '))
  if (pos < 0) { missing++; fails.push(`${item.id} ANCHOR NOT IN TEXT: ${item.anchor}`); continue }
  const a = at[pos], b = at[pos + item.anchor.replace(/\s+/g, ' ').length - 1] + 1
  const overlap = (m: { start: number; end: number }) => Math.min(b, m.end) - Math.max(a, m.start)
  const m = mentions.filter(m => overlap(m) > 0).sort((x, y) => overlap(y) - overlap(x))[0]
  const r = m ? resolve(db, m) : null
  const got = !r ? 'NOT DETECTED' : r.status === 'FOUND' ? r.path : r.status
  const ok = item.expected === 'OUTSIDE' ? !!r && r.status !== 'FOUND' && r.status !== 'AMBIGUOUS' : got === item.expected
  if (item.expected === 'OUTSIDE' && r?.status === 'OUTSIDE') outsideLabelled++
  if (ok) right++
  else fails.push(`${item.id} expected ${item.expected}, got ${got}${m ? ` | mention "${m.text.replace(/\s+/g, ' ').slice(0, 90)}" name=${JSON.stringify(m.name)}` : ''}${r && r.status !== 'FOUND' ? ` | ${r.note.slice(0, 70)}` : ''}`)
}
const n = gold.items.length
console.log(`Real-filing matching: ${right}/${n} correct (${(100 * right / n).toFixed(0)}%)${missing ? `, ${missing} anchors missing` : ''}; ` +
  `${outsideLabelled}/${gold.items.filter((i: any) => i.expected === 'OUTSIDE').length} foreign/High Court citations labelled "Outside coverage"`)
if (verbose || fails.length <= 40) fails.forEach(f => console.log('  ✗ ' + f))
