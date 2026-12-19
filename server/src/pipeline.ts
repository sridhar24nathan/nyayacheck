// The whole check for one document: extract → resolve → read → retrieve → grade.
import { paraRef } from './read/paragraphs.js'
import { McpBlackboard, type Blackboard, type BoardEntry } from './blackboard/blackboard.js'
import { pdfUrl } from './corpus/config.js'
import type { DB } from './corpus/db.js'
import { getJudgment, loadJudgment } from './corpus/judgments.js'
import { extractCitations, SECTION_CHARS, type Citation } from './extract/propositions.js'
import { findMentions } from './extract/mentions.js'
import { grade, LABELS, type Grade, type Label } from './grade/grade.js'
import type { Llm } from './llm/llm.js'
import { resolve, type Resolution } from './resolve/resolve.js'
import { tagParagraphs } from './read/tags.js'
import { candidates } from './retrieve/retrieve.js'

export interface CitationResult {
  citation: Pick<Citation, 'id' | 'text' | 'start' | 'end' | 'name' | 'citations' | 'proposition' | 'propositionFrom' | 'linked'>
  resolution: Resolution
  judgment: { path: string; title: string; date: string | null; neutralCitation: string | null; pdf: string } | null
  label: Label
  grade: Grade | null
  /** What the reading agents wrote to the shared blackboard for the paragraphs this check looked at. */
  evidence: Evidence | null
}

export interface EvidenceParagraph {
  number: string          // the court's paragraph number (or our sequence number if unnumbered)
  role: string | null     // final role used for grading (after the counsel/Court-voice rules)
  summary: string
  chosen: boolean         // the paragraph the grade rests on
  entry: BoardEntry | null
}
export interface Evidence { boardId: string | null; paragraphs: EvidenceParagraph[] }

export interface Report {
  results: CitationResult[]
  counts: Record<Label, number>
  seconds: number
}

/** In a long document, only this many found citations are checked in depth at first (the rest on request). */
export const GRADE_LIMIT = Number(process.env.GRADE_LIMIT || 10)

export async function checkDocument(deps: { db: DB; llm: Llm; blackboard?: Blackboard }, text: string,
  opts: { cacheExtraction?: boolean; only?: string[]; gradeLimit?: number } = {}): Promise<Report> {
  const t0 = Date.now()
  const { db, llm } = deps
  const blackboard = deps.blackboard ?? new McpBlackboard(db)
  try {
    // Free stages first, for every citation: find it, then match it to a judgment.
    const mentions = findMentions(text)
    const resolved = new Map(mentions.map(m => [m.id, resolve(db, m)]))
    // Which found citations get the full check: the ones asked for, else all (short text) or the first few (long text).
    const limit = opts.gradeLimit ?? (text.length <= SECTION_CHARS ? Infinity : GRADE_LIMIT)
    const toGrade = new Set(opts.only ?? mentions.filter(m => resolved.get(m.id)!.status === 'FOUND').slice(0, limit).map(m => m.id))
    const cites = await extractCitations(llm, text, { cache: opts.cacheExtraction, only: toGrade, mentions })
    const results: CitationResult[] = []
    for (const c of cites) {
      if (opts.only && !toGrade.has(c.id)) continue
      const resolution = resolved.get(c.id)!
      const citation = { id: c.id, text: c.text, start: c.start, end: c.end, name: c.name, citations: c.citations,
        proposition: c.proposition, propositionFrom: c.propositionFrom, linked: c.linked }
      if (resolution.status !== 'FOUND') {   // R5: no judgment, no grading
        // AMBIGUOUS is a real case we cannot pin down: never shown as "not found".
        const label: Label = resolution.status === 'OUTSIDE' ? 'OUTSIDE_COVERAGE' : resolution.status === 'AMBIGUOUS' ? 'UNCLEAR' : 'NOT_FOUND'
        results.push({ citation, resolution, judgment: null, label, grade: null, evidence: null })
        continue
      }
      const row = getJudgment(db, resolution.path)!
      const judgment = { path: row.path, title: row.title, date: row.decision_date, neutralCitation: row.neutral_citation, pdf: pdfUrl(row.year, row.path) }
      if (!toGrade.has(c.id)) {   // found, but left for the user to check on request
        results.push({ citation, resolution, judgment, label: 'NOT_CHECKED', grade: null, evidence: null })
        continue
      }
      const { paras } = await loadJudgment(db, resolution.path)
      const found = candidates(db, row.path, c.proposition)
      const tags = await tagParagraphs({ db, llm, blackboard }, row, paras, found)
      const g = await grade(llm, { proposition: c.proposition, judgmentTitle: row.title, paragraphs: found, tags })
      const board = blackboard.entries?.(row.path) ?? null
      const latest = new Map((board?.entries ?? []).filter(e => e.status === 'active').map(e => [e.paragraph, e]))   // newest wins
      const evidence: Evidence = { boardId: board?.boardId ?? null, paragraphs: found.map(p => {
        const number = paraRef(p)
        const t = tags.get(p.seq)
        return { number, role: t?.role ?? null, summary: t?.summary ?? '', chosen: g.paragraph?.seq === p.seq, entry: latest.get(number) ?? null }
      }) }
      results.push({ citation, resolution, label: g.label, grade: g, evidence, judgment })
    }
    const counts = Object.fromEntries(LABELS.map(l => [l, results.filter(r => r.label === l).length])) as Record<Label, number>
    return { results, counts, seconds: (Date.now() - t0) / 1000 }
  } finally {
    if (!deps.blackboard) await blackboard.close()
  }
}
export { getJudgment }
