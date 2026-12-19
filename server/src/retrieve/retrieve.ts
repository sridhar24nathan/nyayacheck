// Stage 4: find the paragraphs most likely to matter for a proposition (BM25 via SQLite FTS5).
// Only the Court's own paragraphs are searched, never headnotes or footnotes.
import type { DB } from '../corpus/db.js'
import { storedParagraphs } from '../corpus/judgments.js'
import type { Para } from '../read/paragraphs.js'

const STOPWORDS = new Set(('a an and are as at be been being by can case cases court courts for from had has have he held her his ' +
  'if in into is it its may must no not of on only or other shall should so such that the their them then there these they ' +
  'this those to under upon was were which while who will with within would supreme judgment law ' +
  'she him once also any every all even any each said').split(' '))

export function queryTerms(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? [])].filter(w => w.length > 1 && !STOPWORDS.has(w))
}

// Paragraphs where the Court sums up its decision. They are long, so BM25 ranks them low,
// but they are where holdings are stated. Always include them.
const CONCLUSION = /\b(?:we (?:hereby )?(?:hold|answer the reference|summari[sz]e|conclude|issue the following directions)|in conclusion|resultantly|to sum up|following directions)\b/i

export function conclusionParagraphs(paras: Para[]): Para[] {
  return paras.filter(p => p.section === 'judgment' && CONCLUSION.test(p.text.slice(0, 220))).slice(-3)
}

/** BM25 top k, plus conclusion paragraphs, in document order. */
export function candidates(db: DB, path: string, proposition: string, k = 10): Para[] {
  const all = storedParagraphs(db, path)
  const picked = new Map([...retrieve(db, path, proposition, k), ...conclusionParagraphs(all)].map(p => [p.seq, p]))
  return [...picked.values()].sort((a, b) => a.seq - b.seq)
}

/**
 * FTS5 query: each word, plus a prefix of longer words, because the stemmer keeps word families apart
 * ("presumption" and "presumed", "construction" and "construe") that a lawyer treats as one.
 */
export function matchQuery(terms: string[]): string {
  return terms.flatMap(t => t.length >= 8 ? [`"${t}"`, `"${t.slice(0, 6)}"*`] : [`"${t}"`]).join(' OR ')
}

export function retrieve(db: DB, path: string, proposition: string, k = 8): Para[] {
  const terms = queryTerms(proposition)
  if (!terms.length) return []
  const seqs = (db.prepare(`SELECT seq FROM paragraphs_fts WHERE paragraphs_fts MATCH ? AND path = ? AND section = 'judgment'
    ORDER BY bm25(paragraphs_fts) LIMIT ?`).all(matchQuery(terms), path, k) as { seq: number }[]).map(r => r.seq)
  const bySeq = new Map(storedParagraphs(db, path).map(p => [p.seq, p]))
  return seqs.map(s => bySeq.get(s)!)
}
