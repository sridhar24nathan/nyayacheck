// Checks eval/gold.json against the corpus, so no quote, paragraph or case in the
// gold set can be made up. Run with: npm run gold:validate   (held-out set: npm run gold:validate -- --set heldout)
import { readFileSync } from 'node:fs'
import { openDb } from '../src/corpus/db.js'
import { storedParagraphs } from '../src/corpus/judgments.js'
import { normaliseCitation, normaliseParty } from '../src/corpus/normalise.js'
import { findMentions } from '../src/extract/mentions.js'
import { resolve } from '../src/resolve/resolve.js'

interface Evidence { paragraph: string; role: string; quote: string }
interface Item {
  id: string; category: string; expected_label: string; citation_text: string
  cited_judgment: { path: string; neutral_citation: string } | null
  evidence: Evidence[]; review_status: string
  source: { type: string; citing_judgment?: string; citing_paragraph?: string; citing_quote?: string
    confirmed_in?: string; paragraph?: string; quote?: string; trap_paragraph?: string; answer_paragraph?: string }
}

const SET = process.argv.includes('--set') ? process.argv[process.argv.indexOf('--set') + 1] : 'gold'
const WANT: Record<string, number> = SET === 'heldout'
  ? { SUPPORTED: 9, NOT_SUPPORTED: 6, COUNSEL_TRAP: 4, PARTLY_SUPPORTED: 4, NOT_FOUND: 4 }
  : { SUPPORTED: 20, NOT_SUPPORTED: 15, COUNSEL_TRAP: 10, PARTLY_SUPPORTED: 5, NOT_FOUND: 10 }
const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

const gold = JSON.parse(readFileSync(new URL(`../../eval/${SET}.json`, import.meta.url), 'utf8')) as { items: Item[] }
// The held-out set must not share a judgment with the development set, or it would not be held out.
if (SET === 'heldout') {
  const dev = new Set((JSON.parse(readFileSync(new URL('../../eval/gold.json', import.meta.url), 'utf8')) as { items: Item[] }).items
    .map(i => i.cited_judgment?.path).filter(Boolean))
  for (const i of gold.items) if (i.cited_judgment && dev.has(i.cited_judgment.path)) console.error(`${i.id}: judgment ${i.cited_judgment.path} is also in gold.json`)
}
const db = openDb()
const errors: string[] = []

/** All Court text filed under one paragraph number (more than one opinion may reuse a number). */
function courtText(path: string, number: string): string | null {
  const hits = storedParagraphs(db, path).filter(p => p.section === 'judgment' && p.number === number)
  return hits.length ? squash(hits.map(p => p.text).join(' ')) : null
}

function checkQuote(id: string, path: string, number: string, quote: string): void {
  const text = courtText(path, number)
  if (text === null) errors.push(`${id}: ${path} has no Court paragraph ${number} (is it fetched?)`)
  else if (!text.includes(squash(quote))) errors.push(`${id}: quote not found verbatim in ${path} para ${number}: "${quote.slice(0, 70)}..."`)
}

const counts: Record<string, number> = {}
const ids = new Set<string>()
const propositions = new Set<string>()
for (const item of gold.items) {
  const { id, category, source } = item
  counts[category] = (counts[category] ?? 0) + 1
  if (ids.has(id)) errors.push(`${id}: duplicate id`)
  ids.add(id)
  const key = `${item.citation_text}|${(item as Item & { proposition: string }).proposition}`
  if (propositions.has(key)) errors.push(`${id}: duplicate citation + proposition`)
  propositions.add(key)

  if (category === 'NOT_FOUND') {
    if (item.cited_judgment || item.evidence.length) errors.push(`${id}: NOT_FOUND must have no judgment or evidence`)
    // The citation must not resolve: run the real stage-1 and stage-2 code on the draft sentence.
    const found = findMentions((item as Item & { draft_sentence: string }).draft_sentence)
    if (found.length !== 1) errors.push(`${id}: ${found.length} mentions found in the draft sentence`)
    for (const m of found) {
      const r = resolve(db, m)
      if (r.status === 'FOUND') errors.push(`${id}: resolves to corpus judgment ${r.path}`)
    }
    if (!['court_confirmed_fake', 'court_confirmed_fake_external', 'real_high_court', 'real_foreign_or_high_court', 'fictitious'].includes(source.type))
      errors.push(`${id}: unknown NOT_FOUND source type ${source.type}`)
    if (source.type === 'court_confirmed_fake') checkQuote(id, source.confirmed_in!, source.paragraph!, source.quote!)
    continue
  }

  const cj = item.cited_judgment
  if (!cj) { errors.push(`${id}: missing cited_judgment`); continue }
  const row = db.prepare('SELECT title, petitioner_norm, neutral_citation FROM judgments WHERE path = ?').get(cj.path) as
    { title: string; petitioner_norm: string; neutral_citation: string | null } | undefined
  if (!row) { errors.push(`${id}: unknown judgment ${cj.path}`); continue }
  if (row.neutral_citation !== cj.neutral_citation) errors.push(`${id}: neutral citation is ${row.neutral_citation}, not ${cj.neutral_citation}`)
  // The citation text must point at this judgment: by neutral/SCR citation, or by petitioner name.
  const byCitation = (db.prepare('SELECT norm FROM citations WHERE path = ?').all(cj.path) as { norm: string }[])
    .some(c => ` ${normaliseCitation(item.citation_text)} `.includes(` ${c.norm} `))
  const firstWord = row.petitioner_norm.split(' ').find(w => w.length > 3) ?? row.petitioner_norm
  if (!byCitation && !normaliseParty(item.citation_text).includes(firstWord))
    errors.push(`${id}: citation "${item.citation_text}" does not match "${row.title}"`)

  if (!item.evidence.length) errors.push(`${id}: no evidence`)
  for (const e of item.evidence) checkQuote(id, cj.path, e.paragraph, e.quote)
  if (source.citing_judgment) checkQuote(id, source.citing_judgment, source.citing_paragraph!, source.citing_quote!)
  if (source.type === 'court_confirmed_misattributed') checkQuote(id, source.confirmed_in!, source.paragraph!, source.quote!)
  if (category === 'COUNSEL_TRAP') {
    const roles = item.evidence.map(e => `${e.role}@${e.paragraph}`)
    if (!roles.includes(`counsel_argument@${source.trap_paragraph}`) || !roles.includes(`court_answer@${source.answer_paragraph}`))
      errors.push(`${id}: trap needs counsel_argument and court_answer evidence matching its source`)
  }
}

for (const [cat, n] of Object.entries(WANT))
  if (counts[cat] !== n) errors.push(`category ${cat}: ${counts[cat] ?? 0} items, expected ${n}`)

const fictitious = gold.items.filter(i => i.source.type === 'fictitious').length
const unchecked = gold.items.filter(i => i.review_status === 'needs human check').length
console.log(`${gold.items.length} items`, counts)
console.log(`${fictitious} fictitious citations (NOT_FOUND only), ${unchecked} still "needs human check"`)
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n  ${errors.join('\n  ')}`)
  process.exit(1)
}
console.log('OK: every paragraph and quote matches the stored judgment text, and no NOT_FOUND item resolves.')
