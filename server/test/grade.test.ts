// Server rules R1–R5, the cache and the blackboard, with a fake model (no network, no key).
import assert from 'node:assert/strict'
import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { McpBlackboard } from '../src/blackboard/blackboard.js'
import { openDb } from '../src/corpus/db.js'
import { indexMetadataRows } from '../src/corpus/indexer.js'
import { storeParagraphs } from '../src/corpus/judgments.js'
import { excerpt, grade, quoteIsVerbatim, verifyQuote, type ModelGrade } from '../src/grade/grade.js'
import { withCache, type Llm, type LlmRequest } from '../src/llm/llm.js'
import { checkDocument } from '../src/pipeline.js'
import type { Para } from '../src/read/paragraphs.js'
import { counselTagIsPlausible, looksLikeCounsel } from '../src/read/roles.js'
import type { Tag } from '../src/read/tags.js'

// Real paragraph text from Lalita Kumari v. Govt. of U.P., 2013 INSC 748 (CC-BY-4.0 dataset).
const COUNSEL: Para = { seq: 40, section: 'judgment', number: '33', label: null, page: 44,
  text: 'In addition, Mr. Shekhar Naphade, learned senior counsel contended that insertion of Section 166A in I PC indicates that registration of FIR is not compulsory for all offences other than what is specified in the said Section.' }
const COURT: Para = { seq: 41, section: 'judgment', number: '34', label: null, page: 45,
  text: 'Although, the argument is as persuasive as it appears, yet, we doubt whether such a presumption can be drawn in contravention to the unambiguous words employed in the said provision.' }
const tags = new Map<number, Tag>([[40, { role: 'COUNSEL_ARGUMENT', summary: '' }], [41, { role: 'ANALYSIS', summary: '' }]])
const PROPOSITION = 'registration of an FIR is not compulsory for offences other than those in Section 166A'

class FakeLlm implements Llm {
  calls: LlmRequest[] = []
  constructor(private answer: (req: LlmRequest) => unknown) {}
  async json<T>(req: LlmRequest): Promise<T> { this.calls.push(req); return this.answer(req) as T }
}
const answer = (a: Partial<ModelGrade>): ModelGrade => ({ label: 'SUPPORTED', best_paragraph: 'P41', exact_quote: null,
  paragraph_role: 'ANALYSIS', reason: 'Because. Also. And more.', confidence: 0.9, ...a })
const run = (llm: Llm, samples = 1) => grade(llm, { proposition: PROPOSITION, judgmentTitle: 'Lalita Kumari', paragraphs: [COUNSEL, COURT], tags }, samples)

test('R1: a quote that is not in the paragraph makes the answer UNCLEAR', async () => {
  const g = await run(new FakeLlm(() => answer({ exact_quote: 'registration of FIR is never compulsory' })))
  assert.equal(g.label, 'UNCLEAR')
  assert.match(g.rules[0], /^R1/)
})

test('R1: whitespace and curly quotes do not break a real quote', () => {
  assert.ok(quoteIsVerbatim('we  doubt whether such a\npresumption can be drawn', COURT.text))
  assert.ok(!quoteIsVerbatim('we', COURT.text))
})

test("R2: counsel's argument can never be SUPPORTED", async () => {
  const g = await run(new FakeLlm(() => answer({ best_paragraph: 'P40', exact_quote: 'registration of FIR is not compulsory for all offences' })))
  assert.equal(g.label, 'NOT_SUPPORTED')
  assert.equal(g.quote, 'registration of FIR is not compulsory for all offences')
  assert.match(g.rules[0], /counsel's submission/)
  assert.equal(g.reason, 'Because. Also.')
})

test('R6: a NOT_SUPPORTED answer with no quote does not show the model\'s own explanation', async () => {
  const g = await run(new FakeLlm(() => answer({ label: 'NOT_SUPPORTED', best_paragraph: null, exact_quote: null, reason: 'The judgment places the burden on the applicant.' })))
  assert.equal(g.label, 'NOT_SUPPORTED')
  assert.equal(g.paragraph, null)
  assert.doesNotMatch(g.reason, /burden/)
  assert.match(g.reason, /None of the 2 paragraphs/)
  assert.ok(g.rules.some(r => r.startsWith('R6')))
})

test('R6: a NOT_SUPPORTED answer with a checked quote keeps its explanation', async () => {
  const g = await run(new FakeLlm(() => answer({ label: 'NOT_SUPPORTED', best_paragraph: 'P41', exact_quote: 'we doubt whether such a presumption can be drawn' })))
  assert.equal(g.label, 'NOT_SUPPORTED')
  assert.equal(g.reason, 'Because. Also.')
  assert.ok(!g.rules.some(r => r.startsWith('R6')))
})

test('R2: the model calling a paragraph OBITER also downgrades it', async () => {
  const g = await run(new FakeLlm(() => answer({ exact_quote: 'we doubt whether such a presumption can be drawn', paragraph_role: 'OBITER' })))
  assert.equal(g.label, 'PARTLY_SUPPORTED')
})

test('R3: disagreeing samples give UNCLEAR and keep every answer', async () => {
  let n = 0
  const g = await run(new FakeLlm(() => answer(n++ === 1
    ? { label: 'CONTRADICTED', exact_quote: 'we doubt whether such a presumption can be drawn' }
    : { label: 'SUPPORTED', exact_quote: 'we doubt whether such a presumption can be drawn' })), 3)
  assert.equal(g.label, 'UNCLEAR')
  assert.equal(g.samples.length, 3)
  assert.match(g.rules.at(-1)!, /^R3/)
})

test('R3: samples split only between NOT_SUPPORTED and CONTRADICTED give NOT_SUPPORTED with a checked paragraph', async () => {
  let n = 0
  const g = await run(new FakeLlm(() => answer(n++ === 0
    ? { label: 'NOT_SUPPORTED', best_paragraph: null }
    : { label: 'CONTRADICTED', exact_quote: 'we doubt whether such a presumption can be drawn' })), 3)
  assert.equal(g.label, 'NOT_SUPPORTED')
  assert.notEqual(g.paragraph, null)
  assert.equal(g.samples.length, 3)
  assert.match(g.rules.at(-1)!, /^R3: all 3 checks/)
})

test('cache: a repeat run does not call the model again', async () => {
  const db = openDb(':memory:')
  const inner = new FakeLlm(() => answer({ label: 'CONTRADICTED', exact_quote: 'we doubt whether such a presumption can be drawn' }))
  const llm = withCache(db, inner)
  const a = await run(llm, 3), b = await run(llm, 3)
  assert.equal(inner.calls.length, 3)
  assert.deepEqual(a, b)
  assert.deepEqual(new Set(inner.calls.map(c => c.sample)), new Set([0, 1, 2]))
})

test('excerpt keeps the sentences that match the proposition', () => {
  const long = 'Opening words. ' + 'Filler sentence about nothing. '.repeat(80) + 'Registration of FIR is mandatory.'
  const e = excerpt(long, 'registration of FIR mandatory', 200)
  assert.ok(e.length <= 230 && e.startsWith('Opening words.') && e.endsWith('Registration of FIR is mandatory.'))
})

test('counsel rule spots submissions but not the Court quoting', () => {
  assert.ok(looksLikeCounsel(COUNSEL.text))
  assert.ok(looksLikeCounsel('It was argued by the learned Additional Solicitor General that a relaxed standard should apply.'))
  assert.ok(!looksLikeCounsel(COURT.text))
  assert.ok(!looksLikeCounsel('We are unable to agree with counsel for the petitioners that there is no intelligible differentia.'))
})

test('pipeline: R5 skips grading for NOT_FOUND; a found citation is graded and written to the blackboard', async () => {
  const db = openDb(':memory:')
  indexMetadataRows(db, [{ title: 'Lalita Kumari versus Govt. of U.P. & Ors.', petitioner: 'Lalita Kumari', respondent: 'Govt. of U.P. & Ors.',
    case_id: '2013 INSC 748', citation: '[2013] 14 S.C.R. 713', path: '2013_14_713_802', year: 2013, decision_date: '12-11-2013' } as never])
  storeParagraphs(db, '2013_14_713_802', [COUNSEL, COURT], { pdfBytes: 1, pages: 1 })
  db.prepare("INSERT OR REPLACE INTO fetched VALUES ('2013_14_713_802', 'x', 1, 1, 2)").run()
  const llm = new FakeLlm(req => req.name === 'propositions'
    ? { items: [{ id: 'c1', proposition: 'registration of an FIR is not compulsory for other offences' }] }
    : req.name === 'paragraph_roles'
      ? { paragraphs: [{ id: '40', role: 'ANALYSIS', summary: 'counsel on 166A' }, { id: '41', role: 'ANALYSIS', summary: 'Court doubts it' }] }
      : answer({ best_paragraph: 'P40', exact_quote: 'registration of FIR is not compulsory for all offences' }))
  const dir = mkdtempSync(path.join(tmpdir(), 'bb-'))
  const blackboard = new McpBlackboard(db, dir)
  try {
    const text = 'Following Lalita Kumari v. Govt. of U.P., 2013 INSC 748, registration of an FIR is not compulsory for other offences. ' +
      'See also Lalitha Kumaravel v. Government of Puducherry, 2026 INSC 1412.'
    const report = await checkDocument({ db, llm, blackboard }, text)
    assert.deepEqual(report.results.map(r => r.label), ['NOT_SUPPORTED', 'NOT_FOUND'])
    assert.equal(llm.calls.filter(c => c.name === 'grade').length, 1)          // R5: only one citation graded
    assert.equal(report.results[0].grade!.paragraph!.role, 'COUNSEL_ARGUMENT') // rule beat the model's tag
    assert.ok(db.prepare('SELECT board_id FROM blackboards').get())
    // The report carries the blackboard's own entries, with provenance, for the paragraphs it looked at.
    const ev = report.results[0].evidence!
    assert.ok(ev.boardId)
    const chosen = ev.paragraphs.find(p => p.chosen)!
    assert.equal(chosen.role, 'COUNSEL_ARGUMENT')                 // final role after the rule
    assert.equal(chosen.entry!.tags[0], 'ANALYSIS')               // what the worker model wrote to the board
    assert.equal(chosen.entry!.createdBy, llm.calls.find(c => c.name === 'paragraph_roles')!.model)
    assert.equal(report.results[1].evidence, null)
  } finally {
    await blackboard.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('R1: a quote missing one word is replaced by the paragraph\'s exact words', async () => {
  const g = await run(new FakeLlm(() => answer({ exact_quote: 'we doubt whether such a presumption can drawn in contravention to the unambiguous words' })))
  assert.equal(g.label, 'SUPPORTED')
  assert.equal(g.quote, 'we doubt whether such a presumption can be drawn in contravention to the unambiguous words')
  assert.match(g.rules[0], /own words are shown/)
})

test('R1: OCR spacing, "..." joins and the header-as-id are handled; made-up words are not', () => {
  // Real OCR text from Shreya Singhal (2015 INSC 257) para 119 and Arnesh Kumar (2014 INSC 463) para 9.
  const shreya = '(a) Section 66Aofthe Information Technology Act, 2000 is struck down in its entirety being violative of Article 19(1 )(a) and not saved under Article 19(2).'
  assert.equal(verifyQuote('Section 66A of the Information Technology Act, 2000 is struck down in its entirety', shreya)?.quote,
    'Section 66Aofthe Information Technology Act, 2000 is struck down in its entirety')
  const arnesh = 'Police officer before arrest, in such cases has to be further · satisfied that such arrest is necessary to prevent such person ·~ ·A · from committing any further offence; or for proper investigation of the case.'
  assert.ok(verifyQuote('has to be further satisfied that such arrest is necessary to prevent such person from committing any further offence', arnesh))
  assert.equal(verifyQuote('Police officer before arrest, in such cases … for proper investigation of the case', arnesh)?.quote,
    'Police officer before arrest, in such cases … for proper investigation of the case')
  assert.equal(verifyQuote('for proper investigation of the case … Police officer before arrest, in such cases', arnesh), null)  // wrong order
  assert.equal(verifyQuote('Section 66A of the Information Technology Act is upheld in its entirety', shreya), null)
  assert.equal(verifyQuote('in such cases has not to be further satisfied that such arrest is necessary', arnesh), null)  // added "not"
})

test('the Court speaking for itself is never tagged as counsel', () => {
  // Real text: Pooja Ramesh Singh (2026 INSC 668) para 9, Vijay Ghanshyam Gadiya (2026 INSC 947) para 4.
  assert.ok(!counselTagIsPlausible('So far as the responsibility of the bar is concerned, we direct the Bar Council of India, being the apex statutory body, to constitute a committee and deliberate on submitting fake material'))
  assert.ok(!counselTagIsPlausible('We have made the effort to individually verify whether such contention of the appellant is correct.'))
  assert.ok(counselTagIsPlausible(COUNSEL.text))
  // Real text: Prakash v. Phulavati (2015 INSC 793) para 7, a party's stand recounted by the Court.
  assert.ok(counselTagIsPlausible('The stand of the defendants-appellants was that the plaintiff could not claim any share in self acquired property of the members of the joint family'))
  assert.ok(counselTagIsPlausible('The defendants relied upon a division bench judgment of the High Court in M. Prithviraj vs. Neelamma N.'))
})

test('long document: every citation is matched, the first are checked, the rest wait for "Check this citation"', async () => {
  const db = openDb(':memory:')
  indexMetadataRows(db, [{ title: 'Lalita Kumari versus Govt. of U.P. & Ors.', petitioner: 'Lalita Kumari', respondent: 'Govt. of U.P. & Ors.',
    case_id: '2013 INSC 748', citation: '[2013] 14 S.C.R. 713', path: '2013_14_713_802', year: 2013, decision_date: '12-11-2013' } as never])
  storeParagraphs(db, '2013_14_713_802', [COUNSEL, COURT], { pdfBytes: 1, pages: 1 })
  db.prepare("INSERT OR REPLACE INTO fetched VALUES ('2013_14_713_802', 'x', 1, 1, 2)").run()
  const llm = new FakeLlm(req => req.name === 'propositions' ? { items: [] }
    : req.name === 'paragraph_roles' ? { paragraphs: [] }
    : answer({ best_paragraph: 'P41', exact_quote: 'we doubt whether such a presumption can be drawn', label: 'NOT_SUPPORTED' }))
  const filler = 'The facts of the case are set out in the annexures and need not be repeated here. '.repeat(900)  // ~72K characters
  const text = 'Registration of an FIR is not compulsory for other offences: Lalita Kumari v. Govt. of U.P., 2013 INSC 748.\n\n' + filler +
    '\n\nA preliminary inquiry is always needed: Lalita Kumari v. Govt. of U.P., 2013 INSC 748.'
  const blackboard = { addFindings: async () => {}, close: async () => {} }
  const report = await checkDocument({ db, llm, blackboard }, text, { gradeLimit: 1 })
  assert.deepEqual(report.results.map(r => r.label), ['NOT_SUPPORTED', 'NOT_CHECKED'])
  assert.ok(report.results[1].judgment)                                           // matched, so the card can link to it
  const sent = llm.calls.filter(c => c.name === 'propositions')
  assert.equal(sent.length, 1)
  assert.ok(sent[0].user.length < 8000, 'only the paragraphs around the citation go to the model, not 72K characters')
  // The card's button: check only that citation.
  const again = await checkDocument({ db, llm, blackboard }, text, { only: [report.results[1].citation.id] })
  assert.equal(again.results.length, 1)
  assert.equal(again.results[0].citation.id, report.results[1].citation.id)
  assert.notEqual(again.results[0].label, 'NOT_CHECKED')
})

test('R1: an OCR-damaged "cannot" in the judgment still matches, but a dropped negation does not', async () => {
  const { verifyQuote } = await import('../src/grade/grade.js')
  const para = 'Contention of the respondents that theAmendment should be read as retrospective being a piece of social legislation cannofbe accepted. Even a social legislation cannot be given retrospective effect.'
  assert.ok(verifyQuote('Contention of the respondents that the Amendment should be read as retrospective being a piece of social legislation cannot be accepted.', para))
  assert.equal(verifyQuote('Contention of the respondents that the Amendment should be read as retrospective being a piece of social legislation can be accepted.', para), null)
})

test('excerpt keeps a sentence where the Court leaves the cited point undecided', async () => {
  const { excerpt } = await import('../src/grade/grade.js')
  const filler = Array.from({ length: 60 }, (_, i) => `The electoral roll was revised in district ${i} after objections were heard.`).join(' ')
  const text = filler + ' In the light of that conclusion, it is unnecessary for us to decide the question whether election in Article 329(b) comprehends the preparation of electoral rolls. ' + filler
  const out = excerpt(text, 'Preparation of electoral roll is not part of election under Article 329(b).')
  assert.match(out, /unnecessary for us to decide/)
})
