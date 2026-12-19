// Text normalisation for matching citations and party names.
// Pure functions, so they are easy to unit-test.

/**
 * Normalise a reporter or neutral citation to a canonical key.
 * Examples:
 *   "[2026] 2 S.C.R. 107"  -> "2026 2 SCR 107"
 *   "2026 INSC 947"        -> "2026 INSC 947"
 *   "2026INSC40"           -> "2026 INSC 40"
 *   "(2019) 5 SCC 1"       -> "2019 5 SCC 1"
 *   "AIR 1973 SC 1461"     -> "AIR 1973 SC 1461"
 *   "2023 SCC OnLine SC 123" -> "2023 SCCONLINE SC 123"
 */
export function normaliseCitation(raw: string): string {
  let s = raw.toUpperCase()
  s = s.replace(/S\.\s*C\.\s*R\./g, 'SCR').replace(/S\.\s*C\.\s*C\./g, 'SCC')
  s = s.replace(/SCC\s+ONLINE/g, 'SCCONLINE')
  s = s.replace(/[\[\]().,]/g, ' ')
  // "2026INSC40" -> "2026 INSC 40"
  s = s.replace(/(\d)([A-Z])/g, '$1 $2').replace(/([A-Z])(\d)/g, '$1 $2')
  return s.replace(/\s+/g, ' ').trim()
}

const DROP_PHRASES = [
  /\band\s+others?\b/g,
  /\band\s+another\b/g,
  /\band\s+anr\b/g,
  /\bors\b/g,
  /\banr\b/g,
  /&\s*ors\b/g,
  /&\s*anr\b/g,
  /\bm\s*\/\s*s\b/g,
  /\bthe\s+state\s+of\b/g,
  /\bstate\s+of\b/g,
  /\bthe\b/g,
  /\betc\b/g,
]

/** Normalise one party name: lower-case, drop "and others", "M/s", "the State of", punctuation. */
export function normaliseParty(raw: string): string {
  let s = raw.toLowerCase()
  for (const re of DROP_PHRASES) s = s.replace(re, ' ')
  s = s.replace(/[^a-z0-9\s]/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}

/** Split a case title like "A versus B" or "A v. B" into two normalised parties. */
export function splitTitle(title: string): { petitioner: string; respondent: string } | null {
  const m = title.match(/^(.*?)\s+(?:versus|vs\.?|v\.?)\s+(.*)$/i)
  if (!m) return null
  return { petitioner: normaliseParty(m[1]), respondent: normaliseParty(m[2]) }
}

/** Convert the dataset's "DD-MM-YYYY" decision date to ISO "YYYY-MM-DD". Returns null if malformed. */
export function isoDate(ddmmyyyy: string | null | undefined): string | null {
  const m = (ddmmyyyy ?? '').match(/^(\d{2})-(\d{2})-(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}
