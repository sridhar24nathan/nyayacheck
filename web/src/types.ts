// Mirrors the report returned by POST /api/check (server/src/pipeline.ts).
export type Label = 'SUPPORTED' | 'PARTLY_SUPPORTED' | 'NOT_SUPPORTED' | 'CONTRADICTED' | 'NOT_FOUND' | 'OUTSIDE_COVERAGE' | 'UNCLEAR' | 'NOT_CHECKED'
export type Role = 'FACTS' | 'COUNSEL_ARGUMENT' | 'ISSUE' | 'ANALYSIS' | 'HOLDING' | 'OBITER' | 'DISSENT'

export interface ModelAnswer { label: Label; best_paragraph: string | null; exact_quote: string | null; reason: string; confidence: number }

export interface CitationResult {
  citation: { id: string; text: string; start: number; end: number; name: string | null; citations: string[]; proposition: string; propositionFrom: 'model' | 'sentence' | 'footnote'; linked?: string }
  resolution: { status: 'FOUND' | 'NOT_FOUND' | 'AMBIGUOUS' | 'OUTSIDE'; note: string; via?: string; candidates?: string[] }
  judgment: { path: string; title: string; date: string | null; neutralCitation: string | null; pdf: string } | null
  label: Label
  grade: {
    label: Label
    paragraph: { seq: number; number: string | null; page: number; role: Role | null; text: string } | null
    quote: string | null; reason: string; confidence: number; rules: string[]; samples: ModelAnswer[]
  } | null
  evidence: Evidence | null
}

/** An entry on the Irys Stateful Swarms blackboard, written when the judgment's paragraph was read. */
export interface BoardEntry { id: string; paragraph: string; content: string; tags: string[]; createdBy: string; confidence: number; status: string }
export interface Evidence {
  boardId: string | null
  paragraphs: { number: string; role: Role | null; summary: string; chosen: boolean; entry: BoardEntry | null }[]
}

export interface Report {
  results: CitationResult[]
  counts: Record<Label, number>
  seconds: number
  text: string
  checkedAt: string
  samples: number
}
