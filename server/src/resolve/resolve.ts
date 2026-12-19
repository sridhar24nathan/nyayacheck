// Stage 2: match a mention to one judgment in the corpus. Never guess.
//   FOUND      exactly one judgment fits
//   NOT_FOUND  nothing fits
//   AMBIGUOUS  several fit and we cannot tell which one is meant
import type { DB } from '../corpus/db.js'
import { normaliseCitation, normaliseParty, splitTitle } from '../corpus/normalise.js'
import type { Mention } from '../extract/mentions.js'

export type Resolution =
  | { status: 'FOUND'; path: string; via: 'citation' | 'party names'; note: string }
  | { status: 'NOT_FOUND' | 'AMBIGUOUS' | 'OUTSIDE'; note: string; candidates: string[] }

/** High Court and foreign reporters: real judgments, but not ones NyayaCheck can read. */
export function outsideCoverage(citation: string): string | null {
  if (/SCC\s+On[Ll]ine\s+(?!SC\b)\w+/.test(citation) || /^AIR\s+\d{4}\s+(?!SC\b)\w+/.test(citation) || /^ILR\b/.test(citation)) return 'a High Court'
  if (/U\.\s?S\.|A\.?C\.?\s*\d|Q\.?B\.?\s*\d|K\.?B\.?\s*\d|W\.?L\.?R|All\s?E\.?R|\b(?:AC|QB|KB)\s+\d/.test(citation)) return 'a foreign court'
  if (/^AIR\s+\d{4}\s+PC\b/.test(citation)) return 'the Privy Council'
  return null
}

interface Row { path: string; title: string; petitioner_norm: string; respondent_norm: string; decision_date: string | null; scr_citation: string | null }

const COLUMNS = 'path, title, petitioner_norm, respondent_norm, decision_date, scr_citation'

// Abbreviations common in Indian drafts, expanded so "State of U.P." meets "State of Uttar Pradesh".
const EXPAND: Record<string, string> = {
  up: 'uttar pradesh', mp: 'madhya pradesh', ap: 'andhra pradesh', hp: 'himachal pradesh', tn: 'tamil nadu', wb: 'west bengal',
  jk: 'jammu kashmir', uoi: 'union india', eci: 'election commission india', cto: 'commercial tax officer',
  cce: 'commissioner central excise', cit: 'commissioner income tax', rbi: 'reserve bank india', sbi: 'state bank india',
  nct: 'national capital territory', govt: 'government', assn: 'association', asstt: 'assistant', corpn: 'corporation',
  corp: 'corporation', commr: 'commissioner', secy: 'secretary', addl: 'additional', dy: 'deputy', distt: 'district',
  mfg: 'manufacturing', co: 'company', dcm: 'delhi cloth general mills', lic: 'life insurance corporation',
}
// Words that carry no identity: titles, filler, and legal noise in names.
const FILLER = new Set(['of', 'and', 'the', 'at', 'for', 'through', 'by', 'in', 'ltd', 'limited', 'pvt', 'private', 'etc', 'dead', 'lrs',
  'state', 'shri', 'sri', 'smt', 'mr', 'mrs', 'ms', 'dr', 'prof', 'his', 'holiness', 'justice', 'hon', 'ble', 'honble', 'retd', 'm', 's', 'registered'])

/** A party name as a set of comparable words: abbreviations expanded, initials joined ("n p ponnuswami" -> "np ponnuswami"). */
export function canonWords(norm: string): string[] {
  const raw = norm.replace(/\b([a-z]+)\d+\b/g, '$1')            // footnote markers glued to words: "cto8"
    .replace(/\b(?:[a-z] )+[a-z]\b/g, m => m.replace(/ /g, ''))   // "a c jose" -> "ac jose"
    .split(' ').filter(Boolean)
  return raw.flatMap(w => (EXPAND[w] ?? w).split(' ')).filter(w => !FILLER.has(w))
}

/** Same word, allowing for the OCR typos in dataset titles ("kastori" for "kasturi", "hlgh" for "high"). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 4) return false
  // Short words: one letter swapped, same length (OCR "kastori"/"kasturi"), never a dropped letter ("kumar"/"kumari").
  if (a.length < 8 || b.length < 8) return a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1
  if (Math.abs(a.length - b.length) > 1) return false
  // Long words: edit distance up to 2 ("inderjit"/"indrajit", "chamarbaugwala"/"chamarbaugwalla").
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length] <= 2
}

/** 0 to 1: how alike two normalised party names are. Whole words only, so "Kumari" never matches "Kumar". */
export function partySimilarity(a: string, b: string): number {
  const A = [...new Set(canonWords(a))], B = [...new Set(canonWords(b))]
  if (!A.length || !B.length) return 0
  const shared = A.filter(x => B.some(y => sameWord(x, y))).length
  const dice = 2 * shared / (A.length + B.length)
  // One name fully inside the other ("Amar" in "Amar Surpur") counts if it is not a tiny fragment.
  const contained = shared === Math.min(A.length, B.length) && shared >= 2 ? 0.85 : 0
  return Math.max(dice, contained)
}

const unlabel = (name: string) => name.replace(/\([^()]*[\d,-][^()]*\)/g, ' ')   // "(Privacy- 9J.)", "(5 JJ.)"; keeps "(India)"

function nameParts(name: string): { petitioner: string; respondent: string | null } {
  const split = splitTitle(unlabel(name))
  if (!split) return { petitioner: normaliseParty(unlabel(name)), respondent: null }
  // "State" alone (a name cut short, or "State o f Kerala") says nothing about which State.
  return { petitioner: split.petitioner, respondent: canonWords(split.respondent).length ? split.respondent : null }
}

function namesAgree(name: string, row: Row, threshold: number): number {
  const q = nameParts(name)
  const p = partySimilarity(q.petitioner, row.petitioner_norm ?? '')
  const r = q.respondent === null ? 1 : partySimilarity(q.respondent, row.respondent_norm ?? '')
  return p >= threshold && r >= 0.5 ? (p * 2 + r) / 3 : 0
}

// Words too common to find candidates with.
const COMMON = new Set(['india', 'union', 'state', 'government', 'high', 'court', 'commissioner', 'officer', 'district', 'company',
  'corporation', 'association', 'secretary', 'pradesh', 'bank', 'board', 'singh', 'kumar', 'others', 'national', 'limited'])
const keys = (norm: string) => canonWords(norm).filter(w => w.length >= 4 && !COMMON.has(w)).sort((a, b) => b.length - a.length).slice(0, 2)

function candidates(db: DB, q: { petitioner: string; respondent: string | null }): Row[] {
  const seen = new Map<string, Row>()
  const like = db.prepare(`SELECT ${COLUMNS} FROM judgments WHERE ' ' || petitioner_norm || ' ' || respondent_norm || ' ' LIKE ?`)
  for (const k of [...keys(q.petitioner), ...(q.respondent ? keys(q.respondent) : [])])
    for (const r of like.all(`%${k.slice(0, Math.max(4, k.length - 2))}%`) as Row[]) seen.set(r.path, r)
  return [...seen.values()]
}

function byNames(db: DB, name: string, year: number | null): Row[] {
  const q = nameParts(name)
  let rows = candidates(db, q)
  // A report's year can be one year after the decision (decided 2015, reported (2016) 2 SCC).
  if (year) rows = rows.filter(r => {
    const y = Number(r.decision_date?.slice(0, 4)), reported = Number(r.path.replace(/^S_/, '').slice(0, 4))
    return (y >= year - 1 && y <= year) || reported === year
  })
  // Without a respondent ("Pooja Ramesh Singh") the name must match closely; it may be either party ("Ashok Kumar").
  const score = (r: Row) => q.respondent !== null ? namesAgree(name, r, 0.8)
    : Math.max(partySimilarity(q.petitioner, r.petitioner_norm ?? ''), partySimilarity(q.petitioner, r.respondent_norm ?? ''))
  const scored = rows.map(r => ({ r, s: score(r) })).filter(x => x.s >= (q.respondent === null ? 0.85 : 0.01))
  const best = Math.max(0, ...scored.map(x => x.s))
  if (scored.length || !year || q.respondent === null) return scored.filter(x => x.s >= best - 0.05).map(x => x.r)
  // Typos on either side ("Lakshmi Chandra Sen" for "Lakshmi Charan Sen"): within the citation's year, accept a
  // strong match on one party and a partial match on the other, but only if exactly one judgment fits.
  const loose = rows.filter(r => {
    const p = partySimilarity(q.petitioner, r.petitioner_norm ?? ''), s2 = partySimilarity(q.respondent!, r.respondent_norm ?? '')
    return (p >= 0.5 && s2 >= 0.8) || (p >= 0.8 && s2 >= 0.5)
  })
  return loose.length === 1 ? loose : []
}

/** "1961 SCR 876", "(1967) 1 SCR 77", "1985 SCR (2) 122": the reported judgment whose pages include the cited page. */
function byScrPage(db: DB, cite: string): Row[] | null {
  const m = cite.match(/((?:19|20)\d{2})[\])]?\s*(Suppl?\.?\s*)?(?:\(?(\d{1,2})\)?\s*)?S\.?\s?C\.?\s?R\.?\s*(?:\((\d{1,2})\)\s*)?(\d+)\s*$/i)
  if (!m) return null
  const [, year, supp, volA, volB, page] = m
  const vol = volA ?? volB
  const rows = db.prepare(`SELECT ${COLUMNS} FROM judgments WHERE path GLOB ?`).all(`${supp ? 'S_' : ''}${year}_*`) as Row[]
  return rows.filter(r => {
    const parts = r.path.replace(/^S_/, '').split('_').map(Number)   // year_vol_first_last
    return parts.length === 4 && (!vol || parts[1] === Number(vol)) && parts[2] <= Number(page) && Number(page) <= parts[3]
  })
}

export function resolve(db: DB, mention: Pick<Mention, 'name' | 'citations'>): Resolution {
  const fail = (status: 'NOT_FOUND' | 'AMBIGUOUS' | 'OUTSIDE', note: string, rows: Row[] = []): Resolution =>
    ({ status, note, candidates: rows.slice(0, 5).map(r => r.path) })

  // 0. Only High Court or foreign citations: a real judgment, but outside what we can check.
  const courts = mention.citations.map(outsideCoverage)
  if (courts.length && courts.every(Boolean))
    return fail('OUTSIDE', `This is a judgment of ${courts[0]}. NyayaCheck reads Supreme Court of India judgments only, so check this one yourself.`)

  // 1. Exact citation match.
  const norms = mention.citations.map(normaliseCitation)
  const hits = new Map<string, Row>()
  const lookup = db.prepare(`SELECT ${COLUMNS} FROM judgments WHERE path IN (SELECT path FROM citations WHERE norm = ?)`)
  for (const n of norms) for (const row of lookup.all(n) as Row[]) hits.set(row.path, row)
  let byPage = false
  if (!hits.size) for (const c of mention.citations) if (/S\.?\s?C\.?\s?R/i.test(c)) for (const row of byScrPage(db, c) ?? []) { hits.set(row.path, row); byPage = true }
  if (byPage && mention.name && ![...hits.values()].some(r => namesAgree(mention.name!, r, 0.5) > 0)) hits.clear()
  if (hits.size) {
    let rows = [...hits.values()]
    if (mention.name) {
      const agreeing = rows.filter(r => namesAgree(mention.name!, r, 0.5) > 0)
      if (!agreeing.length) return fail('NOT_FOUND', `This citation belongs to a different case: ${rows[0].title}.`, rows)
      rows = agreeing
    }
    return rows.length === 1
      ? { status: 'FOUND', path: rows[0].path, via: 'citation', note: '' }
      : fail('AMBIGUOUS', 'More than one judgment carries this citation.', rows)
  }

  // 2. A neutral citation that is not in the index is wrong or invented: do not fall back to names.
  //    (An S.C.R. page we cannot place falls through to names below, with a note.)
  const unknown = mention.citations.find((_, i) => / INSC /.test(norms[i]) && !mention.citations.some(c => / SCR | SCC | AIR /.test(normaliseCitation(c))))
  if (unknown) {
    const near = mention.name ? byNames(db, mention.name, null) : []
    return fail('NOT_FOUND', `No Supreme Court judgment has the citation ${unknown}.` +
      (near.length ? ` A case with these names exists (${near[0].title}), but not under this citation.` : ''), near)
  }

  // 3. SCC, AIR, SCC OnLine or a bare name: match party names, narrowed by the citation's year.
  if (!mention.name) return fail('NOT_FOUND', 'This citation format is not in our index and no case name is given.')
  const year = Number(mention.citations.find(c => !/ AIR /.test(' ' + c))?.match(/(?:19|20)\d{2}/)?.[0]
    ?? mention.citations[0]?.match(/(?:19|20)\d{2}/)?.[0]) || null
  const rows = byNames(db, mention.name, year)
  if (rows.length === 1) {
    return { status: 'FOUND', path: rows[0].path, via: 'party names',
      note: mention.citations.some(c => /S\.?\s?C\.?\s?R/i.test(c))
        ? 'Matched by party names and year; the S.C.R. volume and page given do not match this judgment\'s report.'
        : mention.citations.length ? 'Matched by party names and year; the reporter page number was not checked.' : 'Matched by party names only.' }
  }
  return rows.length
    ? fail('AMBIGUOUS', 'Several judgments have these party names. Add the neutral citation.', rows)
    : fail('NOT_FOUND', 'No Supreme Court judgment in our corpus matches these names.')
}
