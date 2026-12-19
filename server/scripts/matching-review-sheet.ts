// Writes eval/REVIEW-MATCHING.md: one entry per item of eval/real-matching.json, for a human to check
// that each citation from a real filing is labelled with the right Supreme Court judgment.
// Offline: no model calls. Usage: npm run real:review
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DATA_DIR, pdfUrl } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { getJudgment } from '../src/corpus/judgments.js'
import { prepareText } from '../src/extract/clean.js'
import { findMentions } from '../src/extract/mentions.js'
import { resolve } from '../src/resolve/resolve.js'
import { fileToText } from '../src/upload.js'

const file = new URL('../../eval/real-matching.json', import.meta.url)
const gold = JSON.parse(readFileSync(file, 'utf8'))
const db = openDb()
const SHORT: Record<string, string> = Object.fromEntries(Object.entries(gold.documents as Record<string, string>).map(([k, v]) => [v, k]))
const DOC_NAME: Record<string, string> = { R: 'Rejanish C.B.', B: 'Bihar SIR Vol. 1', E: 'Electoral Bonds (SG)', S: 'Sedition reference (SG)' }

const texts = new Map<string, string>()
const mentions = new Map<string, ReturnType<typeof findMentions>>()
async function load(doc: string) {
  if (!texts.has(doc)) {
    const raw = await fileToText({ originalname: doc, mimetype: '', buffer: readFileSync(path.join(DATA_DIR, 'real-tests', doc)) })
    const text = prepareText(raw)
    texts.set(doc, text); mentions.set(doc, findMentions(text))
  }
  return { text: texts.get(doc)!, ms: mentions.get(doc)! }
}

/** The sentence-ish context around the anchor, on one line. */
function context(text: string, anchor: string): string {
  const flat = text.replace(/\s+/g, ' ')
  const i = flat.indexOf(anchor.replace(/\s+/g, ' '))
  if (i < 0) return '(anchor not found in the text)'
  const from = Math.max(0, i - 160), to = Math.min(flat.length, i + anchor.length + 120)
  return (from ? '…' : '') + flat.slice(from, i) + '**' + flat.slice(i, i + anchor.length) + '**' + flat.slice(i + anchor.length, to) + (to < flat.length ? '…' : '')
}

const sections: Record<'IN' | 'OUT', string[]> = { IN: [], OUT: [] }
for (const it of gold.items) {
  const { text, ms } = await load(it.doc)
  // What NyayaCheck gives today: the mention that overlaps the anchor most (same rule as scripts/real-matching.ts).
  let sq = '', at: number[] = []
  for (let i = 0; i < text.length; i++) { if (/\s/.test(text[i])) { if (sq.endsWith(' ')) continue; sq += ' ' } else sq += text[i]; at.push(i) }
  const anchor = it.anchor.replace(/\s+/g, ' ')
  const pos = sq.indexOf(anchor)
  let got = '(anchor not found)'
  if (pos >= 0) {
    const [a, b] = [at[pos], at[pos + anchor.length - 1] + 1]
    const overlap = (m: { start: number; end: number }) => Math.min(b, m.end) - Math.max(a, m.start)
    const m = ms.filter(m => overlap(m) > 0).sort((x, y) => overlap(y) - overlap(x))[0]
    if (m) {
      const r = resolve(db, m)
      got = r.status === 'FOUND' ? (r.path === it.expected ? 'same as the label ✓' : `a different judgment: ${getJudgment(db, r.path)?.title} (${r.path})`)
        : r.status === 'OUTSIDE' ? 'Outside coverage' : r.status === 'NOT_FOUND' ? 'Not found' : 'Unclear (several possible judgments)'
    } else got = '(no citation detected here)'
  }
  const lines = [`### ${it.id} · ${DOC_NAME[SHORT[it.doc]] ?? it.doc}`, '', `**In the filing:** ${context(text, it.anchor)}`, '']
  if (it.expected === 'OUTSIDE') {
    lines.push('**Label:** not a Supreme Court of India judgment (foreign court or High Court), so it must never be matched to one.')
  } else {
    const j = getJudgment(db, it.expected)
    if (!j) lines.push(`**Label:** ${it.expected} (NOT IN THE INDEX: please flag)`)
    else {
      const row = db.prepare('SELECT scr_citation, neutral_citation, decision_date FROM judgments WHERE path = ?').get(it.expected) as
        { scr_citation: string | null; neutral_citation: string | null; decision_date: string | null }
      lines.push(`**Label:** ${j.title} · decided ${row.decision_date ?? '?'} · ${[row.scr_citation, row.neutral_citation].filter(Boolean).join(' · ') || 'no reporter citation in metadata'}`,
        `([judgment PDF](${pdfUrl(j.year, j.path)}), corpus id \`${j.path}\`)`)
    }
  }
  lines.push('', `NyayaCheck today: ${got}`, '', '- [ ] OK', '- [ ] Wrong. Correct answer: ', '')
  sections[it.expected === 'OUTSIDE' ? 'OUT' : 'IN'].push(lines.join('\n'))
}

const out = `# Review: citation matching on real filings (${gold.items.length} items)

These labels were drafted by Claude from the 4 public filings in \`data/real-tests/\`. They are the answer key
for \`npm run real:matching\` (the "97%" number). Please check each one.

**How to check one (about 20 seconds):**
1. Read the citation as written in the filing (in **bold**).
2. Compare it with the label: the party names should be the same case (spelling and OCR typos in the
   dataset title are fine, e.g. "BARIJA" for "Barua"), and the year should fit (the decision year, or the
   year of the report it is printed in).
3. If unsure, open the judgment PDF link and look at the first page.
4. Put an \`x\` in **OK**, or in **Wrong** and write what it should be (another case, or "OUTSIDE").

"NyayaCheck today" is shown only for context. Judge the label, not the tool.

## Part A: Supreme Court of India judgments (${sections.IN.length})

${sections.IN.join('\n')}
## Part B: foreign and High Court citations (${sections.OUT.length})

For these, check only that the case really is not a Supreme Court of India judgment.

${sections.OUT.join('\n')}`
writeFileSync(new URL('../../eval/REVIEW-MATCHING.md', import.meta.url), out)
console.log(`wrote eval/REVIEW-MATCHING.md: ${sections.IN.length} Supreme Court items, ${sections.OUT.length} outside items`)
