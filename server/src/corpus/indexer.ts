// Turns dataset metadata rows into judgments + citations rows.
import type { DB } from './db.js'
import { isoDate, normaliseCitation, normaliseParty } from './normalise.js'

export interface MetadataRow {
  title: string | null
  petitioner: string | null
  respondent: string | null
  description: string | null
  judge: string | null
  citation: string | null      // SCR citation, e.g. "[2026] 2 S.C.R. 107"
  case_id: string | null       // neutral citation, e.g. "2026 INSC 40" (empty for many older judgments)
  decision_date: string | null // DD-MM-YYYY
  disposal_nature: string | null
  path: string | null
  nc_display: string | null    // neutral citation without spaces, e.g. "2026INSC40"
  year: string | number | null
}

/** A neutral citation looks like "2026 INSC 40". The dataset sometimes puts other ids in case_id. */
export function neutralCitationOf(row: MetadataRow): string | null {
  for (const cand of [row.case_id, row.nc_display]) {
    if (!cand) continue
    const norm = normaliseCitation(cand)
    if (/^\d{4} INSC \d+$/.test(norm)) return norm
  }
  return null
}

export function indexMetadataRows(db: DB, rows: MetadataRow[]): number {
  const upsert = db.prepare(`INSERT INTO judgments
    (path, year, title, petitioner, respondent, petitioner_norm, respondent_norm, decision_date,
     neutral_citation, scr_citation, judges, disposal_nature, description)
    VALUES (@path, @year, @title, @petitioner, @respondent, @petitioner_norm, @respondent_norm, @decision_date,
     @neutral_citation, @scr_citation, @judges, @disposal_nature, @description)
    ON CONFLICT(path) DO UPDATE SET year=excluded.year, title=excluded.title, petitioner=excluded.petitioner,
      respondent=excluded.respondent, petitioner_norm=excluded.petitioner_norm, respondent_norm=excluded.respondent_norm,
      decision_date=excluded.decision_date, neutral_citation=excluded.neutral_citation, scr_citation=excluded.scr_citation,
      judges=excluded.judges, disposal_nature=excluded.disposal_nature, description=excluded.description`)
  const addCite = db.prepare(`INSERT OR IGNORE INTO citations (norm, path, kind) VALUES (?, ?, ?)`)

  let n = 0
  const run = db.transaction((batch: MetadataRow[]) => {
    for (const r of batch) {
      if (!r.path || !r.title || r.year == null) continue
      const nc = neutralCitationOf(r)
      upsert.run({
        path: r.path,
        year: Number(r.year),
        title: r.title.trim(),
        petitioner: r.petitioner?.trim() ?? null,
        respondent: r.respondent?.trim() ?? null,
        petitioner_norm: r.petitioner ? normaliseParty(r.petitioner) : null,
        respondent_norm: r.respondent ? normaliseParty(r.respondent) : null,
        decision_date: isoDate(r.decision_date),
        neutral_citation: nc,
        scr_citation: r.citation?.trim() || null,
        judges: r.judge?.trim() || null,
        disposal_nature: r.disposal_nature?.trim() || null,
        description: r.description?.trim() || null,
      })
      if (nc) addCite.run(nc, r.path, 'neutral')
      if (r.citation?.trim()) addCite.run(normaliseCitation(r.citation), r.path, 'scr')
      n++
    }
  })
  run(rows)
  return n
}
