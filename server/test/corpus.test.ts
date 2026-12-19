// Unit tests for the corpus layer: normalisation, indexing, paragraph splitting.
// Fixtures are real judgment text from the Indian Supreme Court Judgments dataset (CC-BY-4.0).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normaliseCitation, normaliseParty, splitTitle, isoDate } from '../src/corpus/normalise.js'
import { openDb } from '../src/corpus/db.js'
import { indexMetadataRows, neutralCitationOf, type MetadataRow } from '../src/corpus/indexer.js'
import { isNextNumber, joinLines, splitJudgment, stripMarginLetters } from '../src/read/paragraphs.js'
import { pdfUrl } from '../src/corpus/config.js'

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')).pages as string[]

test('normaliseCitation handles SCR, neutral, SCC, AIR and SCC OnLine formats', () => {
  assert.equal(normaliseCitation('[2026] 2 S.C.R. 107'), '2026 2 SCR 107')
  assert.equal(normaliseCitation('[2017] 10 SCR 569'), '2017 10 SCR 569')
  assert.equal(normaliseCitation('2026 INSC 947'), '2026 INSC 947')
  assert.equal(normaliseCitation('2026INSC40'), '2026 INSC 40')
  assert.equal(normaliseCitation('(2014) 8 SCC 273'), '2014 8 SCC 273')
  assert.equal(normaliseCitation('AIR 1973 SC 1461'), 'AIR 1973 SC 1461')
  assert.equal(normaliseCitation('2026 SCC OnLine SC 1258'), '2026 SCCONLINE SC 1258')
})

test('normaliseParty drops "and others", "M/s", "the State of" and punctuation', () => {
  assert.equal(normaliseParty('M/S MGI DEVELOPERS AND PROMOTERS AND ANOTHER'), 'mgi developers and promoters')
  assert.equal(normaliseParty('THE STATE OF GUJARAT & ORS.'), 'gujarat')
  assert.equal(normaliseParty('Union of India & Anr.'), 'union of india')
  assert.deepEqual(splitTitle('Arnesh Kumar v. State of Bihar & Anr.'), { petitioner: 'arnesh kumar', respondent: 'bihar' })
  assert.deepEqual(splitTitle('VIJAY GHANSHYAM GADIYA versus UNION OF INDIA & ANR.'), { petitioner: 'vijay ghanshyam gadiya', respondent: 'union of india' })
  assert.equal(isoDate('02-09-2026'), '2026-09-02')
  assert.equal(isoDate('2026-09-02'), null)
})

test('pdfUrl uses the _EN suffix the bucket actually has', () => {
  assert.equal(pdfUrl(2026, '2026_9_423_427'),
    'https://indian-supreme-court-judgments.s3.amazonaws.com/data/pdf/year=2026/english/2026_9_423_427_EN.pdf')
})

test('indexer stores neutral and SCR citations for exact lookup', () => {
  const db = openDb(':memory:')
  const row: MetadataRow = {
    title: 'VIJAY GHANSHYAM GADIYA versus UNION OF INDIA & ANR.', petitioner: 'VIJAY GHANSHYAM GADIYA',
    respondent: 'UNION OF INDIA & ANR.', description: null, judge: 'DIPANKAR DATTA', citation: '[2026] 9 S.C.R. 423',
    case_id: '2026 INSC 947', decision_date: '02-09-2026', disposal_nature: 'Appeal(s) allowed',
    path: '2026_9_423_427', nc_display: '2026INSC947', year: '2026',
  }
  assert.equal(indexMetadataRows(db, [row]), 1)
  const hits = db.prepare(`SELECT path, kind FROM citations WHERE norm = ?`).all(normaliseCitation('[2026] 9 SCR 423'))
  assert.deepEqual(hits, [{ path: '2026_9_423_427', kind: 'scr' }])
  assert.equal((db.prepare(`SELECT path FROM citations WHERE norm = '2026 INSC 947'`).get() as { path: string }).path, '2026_9_423_427')
  // case_id that is not a neutral citation is ignored
  assert.equal(neutralCitationOf({ ...row, case_id: 'ESCR010003292026', nc_display: '' }), null)
})

test('isNextNumber accepts only the next paragraph number', () => {
  assert.ok(isNextNumber(null, '1'))
  assert.ok(!isNextNumber(null, '7'))
  assert.ok(isNextNumber('2', '3'))
  assert.ok(isNextNumber('3', '3.1'))
  assert.ok(isNextNumber('3.1', '3.2'))
  assert.ok(isNextNumber('3.2', '4'))
  assert.ok(!isNextNumber('5', '7'))   // a quoted "7." inside para 5 must not start a paragraph
  assert.ok(!isNextNumber('5', '5'))
})

test('margin letters and hyphenated line breaks are cleaned', () => {
  assert.equal(stripMarginLetters('C 5. Denying these allegations'), '5. Denying these allegations')
  assert.equal(stripMarginLetters('A · 3. Leave granted.'), '3. Leave granted.')
  assert.equal(stripMarginLetters('investigation of the case; or to prevent the accused from A'), 'investigation of the case; or to prevent the accused from')
  assert.equal(joinLines(['the decision-', 'making process', 'cannot be denied']), 'the decision-making process cannot be denied')
})

test('splitJudgment: 2026 INSC 947 (newer layout) separates headnotes, Court paragraphs and footnotes', () => {
  const paras = splitJudgment(fixture('2026_9_423_427.pages.json'))
  const court = paras.filter(p => p.section === 'judgment')
  assert.deepEqual(court.map(p => p.number), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'])
  // Para 4 is the Court's finding about misused ratios.
  assert.match(court[3].text, /do not lay down the ratio deduced therefrom/)
  // Para 5 quotes para 7 of Pooja Ramesh Singh; the quoted "7." stays inside para 5.
  assert.match(court[4].text, /zero-tolerance mode/)
  // The reporter's headnotes are kept, but never as Court text.
  const headnotes = paras.filter(p => p.section === 'headnote')
  assert.ok(headnotes.some(h => h.label === 'Headnotes' && /Rs\.425 crores/.test(h.text)))
  assert.ok(!court.some(p => /Headnotes prepared by/.test(p.text)))
  // Footnote 4 carries the SCC OnLine citation and is not glued into a paragraph.
  const fn4 = paras.find(p => p.section === 'footnote' && p.label === '4')
  assert.equal(fn4?.text, '2026 SCC OnLine SC 1258')
  assert.ok(!court[4].text.includes('2026 SCC OnLine SC 1258'))
})

test('splitJudgment: 2014 INSC 463 (older OCR layout) finds all 18 Court paragraphs', () => {
  const paras = splitJudgment(fixture('2014_8_128_143.pages.json'))
  const court = paras.filter(p => p.section === 'judgment')
  assert.deepEqual(court.map(p => p.number), Array.from({ length: 18 }, (_, i) => String(i + 1)))
  assert.equal(court[0].label, 'CHANDRAMAULI KR. PRASAD, J.')
  assert.match(court[0].text, /^The petitioner apprehends his arrest/)
  assert.match(court[4].text, /^Denying these allegations/)  // "C 5." margin letter removed
  // The reporter's "HELD: 1.1." numbering in the headnote is not mistaken for Court paragraphs.
  assert.ok(!court.some(p => /^HELD/.test(p.text)))
})

test('a bare upper-case JUDGMENT heading ends the headnote (2020 INSC 31 layout)', () => {
  const paras = splitJudgment(['HEADNOTE\n1. A point written by the law reporter.\nJUDGMENT\nN. V. RAMANA, J.\n1. Text of the Court.'])
  assert.deepEqual(paras.filter(p => p.section === 'judgment').map(p => [p.number, p.text]), [['1', 'Text of the Court.']])
})

test('an old report with no paragraph numbers is cut into passages from the author line on, with no invented numbers', async () => {
  const { cachedPdfPath } = await import('../src/corpus/fetch.js')
  const { existsSync } = await import('node:fs')
  const file = cachedPdfPath(1952, '1952_1_218_240')    // N. P. Ponnuswami v. Returning Officer, Namakkal (1952)
  if (!existsSync(file)) return
  const { pdfToText } = await import('../src/corpus/pdftext.js')
  const paras = splitJudgment((await pdfToText(new Uint8Array(readFileSync(file)))).pages)
  const court = paras.filter(p => p.section === 'judgment')
  assert.ok(court.length > 10)
  assert.ok(court.every(p => p.number === null))
  assert.match(court[0].text, /^This is an appeal from an order of the Madras High Court/)
  // The reporter's headnote stays out of the Court's text.
  assert.ok(!court.some(p => /Constitution of India Arts\. 226, 324/.test(p.text)))
})

test('an old report that numbers only its final directions keeps the unnumbered reasoning before them', async () => {
  const { cachedPdfPath } = await import('../src/corpus/fetch.js')
  const { existsSync } = await import('node:fs')
  const file = cachedPdfPath(1995, '1995_1_877_896')    // Lal Babu Hussein v. Electoral Registration Officer (1995)
  if (!existsSync(file)) return
  const { pdfToText } = await import('../src/corpus/pdftext.js')
  const court = splitJudgment((await pdfToText(new Uint8Array(readFileSync(file)))).pages).filter(p => p.section === 'judgment')
  assert.match(court[0].text, /^These three cases/)                 // starts after "delivered by AHMADI, CJ."
  assert.equal(court[0].label, 'AHMADI')
  assert.ok(court.some(p => p.number === null && /procedural requirements/.test(p.text)))
  assert.deepEqual(court.filter(p => p.number).map(p => p.number), ['1', '2', '3', '4', '5', '6', '7', '8', '9'])
})

test('a section heading printed after a paragraph moves to the paragraph it introduces', async () => {
  const { moveTrailingHeadings } = await import('../src/read/paragraphs.js')
  const p = (seq: number, number: string | null, text: string) => ({ seq, number, text, section: 'judgment' as const, label: null, page: 1 })
  const [a, b] = moveTrailingHeadings([
    p(0, '90', 'It must be struck down on the ground of overbreadth. Possibility of an act being abused is not a ground to test its validity:'),
    p(1, '91', 'The learned Additional Solicitor General cited judgments.'),
  ])
  assert.equal(a.text, 'It must be struck down on the ground of overbreadth.')
  assert.match(b.text, /^Possibility of an act being abused is not a ground to test its validity: The learned/)
  // A lead-in to a quotation stays where it is.
  const [c] = moveTrailingHeadings([p(0, '5', 'The Court considered the rule. It says:'), p(1, '6', '"quoted words"')])
  assert.match(c.text, /It says:$/)
})
