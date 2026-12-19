// SQLite schema for the corpus index.
// judgments: one row per judgment (from the dataset's metadata).
// citations: every known citation for a judgment, normalised for exact lookup.
// paragraphs: numbered paragraphs, filled in only for judgments we have fetched.
// paragraphs_fts: FTS5 full-text index over paragraph text (BM25 search in stage 4).
import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DB_PATH } from './config.js'

export type DB = Database.Database

export function openDb(file: string = DB_PATH): DB {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  migrate(db)
  return db
}

export function migrate(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS judgments (
      path TEXT PRIMARY KEY,           -- dataset id, e.g. 2026_2_107_127
      year INTEGER NOT NULL,           -- dataset folder year (used to build the PDF URL)
      title TEXT NOT NULL,
      petitioner TEXT,
      respondent TEXT,
      petitioner_norm TEXT,
      respondent_norm TEXT,
      decision_date TEXT,              -- ISO YYYY-MM-DD
      neutral_citation TEXT,           -- e.g. "2026 INSC 40", may be empty for older judgments
      scr_citation TEXT,               -- e.g. "[2026] 2 S.C.R. 107"
      judges TEXT,
      disposal_nature TEXT,
      description TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_judgments_year ON judgments(year);
    CREATE INDEX IF NOT EXISTS idx_judgments_pet ON judgments(petitioner_norm);

    CREATE TABLE IF NOT EXISTS citations (
      norm TEXT NOT NULL,              -- normaliseCitation() output
      path TEXT NOT NULL REFERENCES judgments(path),
      kind TEXT NOT NULL,              -- 'neutral' | 'scr'
      PRIMARY KEY (norm, path)
    );

    CREATE TABLE IF NOT EXISTS fetched (
      path TEXT PRIMARY KEY REFERENCES judgments(path),
      fetched_at TEXT NOT NULL,
      pdf_bytes INTEGER NOT NULL,
      page_count INTEGER NOT NULL,
      paragraph_count INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paragraphs (
      path TEXT NOT NULL REFERENCES judgments(path),
      seq INTEGER NOT NULL,            -- order in the document, 0-based
      section TEXT NOT NULL,           -- 'judgment' (the Court's own text), 'headnote' (written by the law
                                       -- reporter, NOT the Court), 'footnote', 'preamble' or 'trailer'
      number TEXT,                     -- the Court's paragraph number, e.g. "42" or "42.1"; null otherwise
      label TEXT,                      -- heading for headnote blocks, e.g. "Headnotes"; footnote number
      page INTEGER NOT NULL,           -- 1-based PDF page where the entry starts
      text TEXT NOT NULL,
      PRIMARY KEY (path, seq)
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS paragraphs_fts USING fts5(
      text, path UNINDEXED, seq UNINDEXED, section UNINDEXED, tokenize = 'porter unicode61'
    );
  `)
}
