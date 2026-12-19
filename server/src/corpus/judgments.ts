// Load a judgment's paragraphs, fetching and parsing its PDF the first time only.
// The PDF is cached on disk (fetch.ts) and the parsed paragraphs are cached in SQLite,
// so a judgment is downloaded and parsed at most once.
import type { DB } from './db.js'
import { fetchJudgmentPdf } from './fetch.js'
import { pdfToText } from './pdftext.js'
import { splitJudgment, type Para } from '../read/paragraphs.js'

export interface JudgmentRow {
  path: string; year: number; title: string; decision_date: string | null
  neutral_citation: string | null; scr_citation: string | null
}

export function getJudgment(db: DB, path: string): JudgmentRow | undefined {
  return db.prepare(`SELECT path, year, title, decision_date, neutral_citation, scr_citation
    FROM judgments WHERE path = ?`).get(path) as JudgmentRow | undefined
}

export function storedParagraphs(db: DB, path: string): Para[] {
  return db.prepare(`SELECT seq, section, number, label, page, text FROM paragraphs WHERE path = ? ORDER BY seq`)
    .all(path) as Para[]
}

export function storeParagraphs(db: DB, path: string, paras: Para[], meta: { pdfBytes: number; pages: number }): void {
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM paragraphs WHERE path = ?`).run(path)
    db.prepare(`DELETE FROM paragraphs_fts WHERE path = ?`).run(path)
    const ins = db.prepare(`INSERT INTO paragraphs (path, seq, section, number, label, page, text) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    const fts = db.prepare(`INSERT INTO paragraphs_fts (text, path, seq, section) VALUES (?, ?, ?, ?)`)
    for (const p of paras) {
      ins.run(path, p.seq, p.section, p.number, p.label, p.page, p.text)
      fts.run(p.text, path, p.seq, p.section)
    }
    db.prepare(`INSERT INTO fetched (path, fetched_at, pdf_bytes, page_count, paragraph_count) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET fetched_at=excluded.fetched_at, pdf_bytes=excluded.pdf_bytes,
        page_count=excluded.page_count, paragraph_count=excluded.paragraph_count`)
      .run(path, new Date().toISOString(), meta.pdfBytes, meta.pages, paras.filter(p => p.section === 'judgment').length)
  })
  tx()
}

/** Returns the judgment's paragraphs. Downloads + parses only if not already in the database. */
export async function loadJudgment(db: DB, path: string, opts: { reparse?: boolean } = {}): Promise<{ row: JudgmentRow; paras: Para[]; cached: boolean }> {
  const row = getJudgment(db, path)
  if (!row) throw new Error(`unknown judgment: ${path}`)
  const done = db.prepare(`SELECT 1 FROM fetched WHERE path = ?`).get(path)
  if (done && !opts.reparse) return { row, paras: storedParagraphs(db, path), cached: true }
  const pdf = await fetchJudgmentPdf(row.year, path)
  const text = await pdfToText(pdf.bytes)
  const paras = splitJudgment(text.pages)
  storeParagraphs(db, path, paras, { pdfBytes: pdf.bytes.length, pages: text.pages.length })
  return { row, paras, cached: false }
}
