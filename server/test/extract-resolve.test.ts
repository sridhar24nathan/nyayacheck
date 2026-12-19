// Every gold draft sentence must give one mention, and each must resolve to the right judgment.
// Uses the real local corpus index; no model calls.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { DB_PATH } from '../src/corpus/config.js'
import { openDb } from '../src/corpus/db.js'
import { findMentions } from '../src/extract/mentions.js'
import { resolve } from '../src/resolve/resolve.js'

interface Item { id: string; citation_text: string; draft_sentence: string; cited_judgment: { path: string } | null; acceptable_labels: string[] }
const items = (JSON.parse(readFileSync(new URL('../../eval/gold.json', import.meta.url), 'utf8')) as { items: Item[] }).items

test('gold sentences: exactly one mention each, covering the citation', () => {
  const wrong = items.flatMap(i => {
    const found = findMentions(i.draft_sentence)
    const bare = (x: string) => x.replace(/[^A-Za-z0-9]/g, '')
    const ok = found.length === 1 && bare(found[0].text) === bare(i.citation_text)
    return ok ? [] : [`${i.id}: ${JSON.stringify(found.map(m => m.text))}`]
  })
  assert.deepEqual(wrong, [])
})

test('gold citations resolve to the right judgment, or not at all', { skip: !existsSync(DB_PATH) && 'no corpus index' }, () => {
  const db = openDb()
  const wrong = items.flatMap(i => {
    const [m] = findMentions(i.draft_sentence)
    if (!m) return [`${i.id}: no mention`]
    const r = resolve(db, m)
    const got = r.status === 'FOUND' ? r.path : r.status
    const want = i.cited_judgment?.path ?? 'NOT_FOUND'
    // A real High Court judgment may also be reported as outside our coverage.
    const ok = got === want || (want === 'NOT_FOUND' && got === 'OUTSIDE' && i.acceptable_labels.includes('OUTSIDE_COVERAGE'))
    return ok ? [] : [`${i.id}: ${m.name} ${m.citations} -> ${got} (want ${want}) ${r.note}`]
  })
  assert.deepEqual(wrong, [])
})

test('a proposition is never taken from another paragraph of the draft', async () => {
  const { extractCitations } = await import('../src/extract/propositions.js')
  const text = 'Arrest is not automatic in Section 498-A cases: Arnesh Kumar v. State of Bihar, 2014 INSC 463.\n\n' +
    'Registration of an FIR is mandatory for a cognizable offence: Lalita Kumari v. Govt. of U.P., 2013 INSC 748.'
  // A model that swaps the two answers.
  const swapped = { json: async () => ({ items: [
    { id: 'c1', proposition: 'Registration of an FIR is mandatory for a cognizable offence' },
    { id: 'c2', proposition: 'Arrest is not automatic in Section 498-A cases' }] }) } as never
  const cites = await extractCitations(swapped, text)
  assert.deepEqual(cites.map(c => [c.proposition, c.propositionFrom]), [
    ['Arrest is not automatic in Section 498-A cases', 'sentence'],
    ['Registration of an FIR is mandatory for a cognizable offence', 'sentence']])
})

test('a case name at the start of a paragraph does not reach into the paragraph before', () => {
  const text = 'See Lalita Kumari v. Govt. of U.P., [2013] 14 S.C.R. 713.\n\nIn Pooja Ramesh Singh, 2026 INSC 668, the orders were set aside.'
  assert.deepEqual(findMentions(text).map(m => m.text), ['Lalita Kumari v. Govt. of U.P., [2013] 14 S.C.R. 713', 'Pooja Ramesh Singh, 2026 INSC 668'])
})

test('a footnote citation is cited for its own words, or else for the body sentence with the marker', async () => {
  const { footnoteSpan } = await import('../src/extract/propositions.js')
  const at = (text: string, cite: string) => {
    const m = findMentions(text).find(x => x.text.includes(cite))!
    const s = footnoteSpan(text, m)
    return s && text.slice(...s)
  }
  // Own words after the citation (the Bihar filing's footnote 20).
  const a = 'It commences from the notification and ends with the result. Also\nsee20\nG. SCOPE\nDRAWN BY:-\nMS. A\n' +
    '20 Also see NP Ponnuswami (1952) 1 SCC 94 (6 judges) "election" under 329(b) has a wide meaning and includes the entire process\n9'
  assert.match(at(a, 'Ponnuswami')!, /^"election" under 329\(b\) has a wide meaning/)
  // Only a pinpoint: the body sentence carrying the marker (the Bihar filing's footnote 8).
  const b = 'Citizenship is conferred by the State. Citizenship was ascertained in State Trading Corpn. of India Ltd. v. CTO8, as the right to have rights.\n' +
    'Other text here.\n8 1963 SCC OnLine SC 3, para 13.\n7'
  assert.equal(at(b, 'SCC OnLine'), 'Citizenship was ascertained in State Trading Corpn. of India Ltd. v. CTO8, as the right to have rights.')
  // A numbered paragraph is not a footnote, and with no marker in the body nothing is claimed.
  assert.equal(at('16. In State of Punjab v. Singh, (2002) 3 SCC 1 the Court held a long enough point here.', 'SCC'), null)
  assert.equal(at('Body text with no marker.\n5 Kumar v. State, (2002) 3 SCC 1 held something long enough to count.', 'SCC'), null)
})
