// Writes eval/REVIEW.md: the gold items the human reviewer checks, in readable form.
// All 10 counsel-argument traps, plus a fixed sample of the other categories.
// With --pending, writes eval/REVIEW-2.md instead: every item still marked "needs human check"
// (REVIEW.md, which holds the reviewer's ticks, is left alone).
import { readFileSync, writeFileSync } from 'node:fs'
import { openDb } from '../src/corpus/db.js'
import { getJudgment } from '../src/corpus/judgments.js'
import { pdfUrl } from '../src/corpus/config.js'

const SAMPLE = ['G06', 'G08', 'G13', 'G18', 'G25', 'G31', 'G35', 'G46', 'G49', 'G51', 'G54']
const gold = JSON.parse(readFileSync(new URL('../../eval/gold.json', import.meta.url), 'utf8'))
const db = openDb()

function block(i: any): string {
  const out = [`## ${i.id} · ${i.category} · expected ${i.expected_label}`, '', `**Draft sentence:** ${i.draft_sentence}`, '']
  if (i.cited_judgment) {
    const row = getJudgment(db, i.cited_judgment.path)!
    out.push(`**Judgment:** [${row.title}](${pdfUrl(row.year, row.path)}), ${row.neutral_citation}`, '')
  }
  for (const e of i.evidence) out.push(`**Para ${e.paragraph} (${e.role.replace('_', ' ')}):**`, `> ${e.quote}`, '')
  const src = i.source
  if (src.type === 'court_confirmed_fake') out.push(`**Confirmed fake in ${src.confirmed_in} para ${src.paragraph}:**`, `> ${src.quote}`, '')
  if (src.type === 'court_confirmed_fake_external') {
    out.push(`**Confirmed AI fake by ${src.court}**, in [${src.case}](${src.url}). Listed there as: \`${src.listed_as}\``, '')
    for (const e of src.evidence) out.push(`**Para ${e.paragraph}:**`, `> ${e.quote}`, '')
  }
  if (src.type === 'real_high_court') out.push(`**Real ${src.court} judgment** (not a Supreme Court case), cited in [${src.cited_in}](${src.url}) para ${src.paragraph}:`, `> ${src.quote}`, '')
  if (src.type === 'harvested') out.push(`**Where a later judgment cites it** (${src.citing_judgment} para ${src.citing_paragraph}):`, `> ${src.citing_quote}`, '')
  if (i.notes) out.push(`*Note:* ${i.notes}`, '')
  out.push('- [ ] OK   - [ ] Change: ', '')
  return out.join('\n')
}

const CHECK: Record<string, string> = {
  SUPPORTED: 'Check: the quote is the Court itself (not counsel) and states the same point as the draft sentence, with the same scope.',
  NOT_SUPPORTED: 'Check: the draft sentence really says something the quoted paragraph does NOT say (negated, different point, or wider/narrower scope).',
  PARTLY_SUPPORTED: 'Check: the paragraph backs part of the draft sentence but not all of it (e.g. the draft drops a condition).',
  NOT_FOUND: 'Check: open the linked order and confirm the citation is listed there as fake or as a High Court case. It must not be a Supreme Court judgment.',
}

if (process.argv.includes('--pending')) {
  const pending = gold.items.filter((i: any) => i.review_status !== 'checked')
  const groups = ['SUPPORTED', 'NOT_SUPPORTED', 'PARTLY_SUPPORTED', 'NOT_FOUND']
  const parts = groups.flatMap((c, n) => {
    const items = pending.filter((i: any) => i.category === c)
    return items.length ? [`# Part ${n + 1}: ${c.replace('_', ' ')} (${items.length})`, '', `*${CHECK[c]}*`, '', ...items.map(block)] : []
  })
  writeFileSync(new URL('../../eval/REVIEW-2.md', import.meta.url), [
    '# Gold set review, round 2', '',
    `The ${pending.length} items not yet checked. Generated from \`eval/gold.json\` by \`npm run gold:review -- --pending\`.`,
    'Paragraph numbers are S.C.R. numbers. Click a judgment title to open its PDF.', '',
    'How to mark: replace `[ ]` with `[yes]` after OK, or write what to change after "Change:". Save the file and tell me.', '',
    ...parts,
  ].join('\n'))
  console.log(`eval/REVIEW-2.md: ${pending.length} items`)
  process.exit(0)
}

const traps = gold.items.filter((i: any) => i.category === 'COUNSEL_TRAP')
const sample = gold.items.filter((i: any) => SAMPLE.includes(i.id))
writeFileSync(new URL('../../eval/REVIEW.md', import.meta.url), [
  '# Gold set review', '',
  'Generated from `eval/gold.json` by `npm run gold:review`. Paragraph numbers are S.C.R. numbers.',
  'For each trap, check that (1) the first quote is counsel arguing, and (2) the Court did not accept it.', '',
  `# Part 1: all ${traps.length} counsel-argument traps`, '', ...traps.map(block),
  `# Part 2: a sample of ${sample.length} other items`, '', ...sample.map(block),
].join('\n'))
console.log(`eval/REVIEW.md: ${traps.length} traps + ${sample.length} sampled items`)
