// Split the text of a Supreme Court Reports (SCR) PDF into the Court's numbered paragraphs.
//
// Layout of these PDFs (checked on 2026 INSC 947 and older reports):
//   - pages 1–2: a reporter's summary ("Issue for Consideration", "Headnotes", "Case Law Cited", ...).
//     This is written by the law reporter, NOT by the Court, so it is kept apart as section 'headnote'.
//   - a marker line "Judgment / Order of the Supreme Court", after which the Court's text starts.
//   - every page starts with a running header such as "424 [2026] 9 S.C.R.Supreme Court Reports".
//   - footnotes sit at the bottom of a page as "1 second respondent" (number, space, no dot),
//     while paragraphs start "2. The Additional ..." (number, dot).
//   - judgments quote earlier judgments, and the quotes carry their own paragraph numbers
//     (e.g. "7. It is necessary ..." inside para 5). A number only starts a new paragraph if it is
//     the next one in sequence, so quoted numbers stay inside the paragraph that quotes them.

export type Section = 'judgment' | 'headnote' | 'footnote' | 'preamble' | 'trailer'

export interface Para {
  seq: number
  section: Section
  number: string | null
  label: string | null   // headnote heading, footnote number, or the opinion's author for Court paragraphs
  page: number
  text: string
}

const RUNNING_HEADER = [
  /^\d{1,4}\s*\[\d{4}[\])]\s*\d+\s*S\.\s*C\.\s*R\./,     // "424 [2026] 9 S.C.R.Supreme Court Reports"
  /^\[\d{4}[\])]\s*(?:SUPP\.\s*)?\d+\s*S\.\s*C\.\s*R\./i,  // "[2026] 9 S.C.R. 425Vijay ... v. ..." (also OCR "[2016)")
  /^\d{1,4}\s+SUPREME COURT REPORTS\b/i,                     // older layout: "130 SUPREME COURT REPORTS [2014] 8 S.C.R."
  /^[A-Z0-9 .,&'()/-]+\sV\.?\s[A-Z0-9 .,&'()/-]+\s\d{1,4}$/,  // older layout: "ARNESH KUMAR v. STATE OF BIHAR 131"
]
// Where the Court's own text begins. Newer reports (about 2024 on) use the first marker,
// older ones the second.
const JUDGMENT_START = [
  /^Judgment\s*\/\s*Order\s+of\s+the\s+Supreme\s+Court\s*$/i,
  /^The\s+(?:following\s+)?(?:Judgment|Order|Judgments|Orders)\s+(?:of\s+the\s+Court\s+)?(?:was|were)\s+(?:delivered|passed)\s+by\b/i,
  /^J\s*U\s*D\s*G\s*M\s*E\s*N\s*T$/,     // a bare "JUDGMENT" heading (e.g. 2020 INSC 31); upper case only
  /^O\s*R\s*D\s*E\s*R$/,
]
const isJudgmentStart = (t: string) => JUDGMENT_START.some(re => re.test(t))
// "R. F. NARIMAN, J. 1. Leave granted." — an opinion opening with its author's name.
// Also "P. SATHASIVAM, CJI. 1. ..." and "A. K. SIKRI, J. The appellants ..." (first paragraph left unnumbered).
const AUTHOR_PREFIX = /^((?:[A-Z][A-Za-z.'-]*\s*)+(?:\([A-Za-z.]+\)\s*)?,\s*(?:CJI\.?|(?:C\.\s*)?J\.))\s+/
// Page furniture in older reports: "[A. K. SIKRI, J.]" at the top, the case title in capitals at the bottom.
const PAGE_FURNITURE = [
  /^\[(?:[A-Z][A-Za-z.'-]*\s*)+,\s*(?:CJI\.?|(?:C\.\s*)?J\.)\]$/,
  /^[A-Z0-9 .,&@'()/-]+ V\. [A-Z0-9 .,&@'()/-]+$/,
]
const TRAILER_START = /^(Result of the case:|†\s*Headnotes prepared by|Headnotes prepared by)/i
const HEADNOTE_HEADINGS = [
  'Issue for Consideration', 'Headnotes', 'Case Law Cited', 'List of Acts', 'List of Keywords',
  'Case Arising From', 'Appearances for Parties', 'Other Case Details Including Impugned Judgment',
]
const PARA_START = /^(\d{1,3}(?:\.\d{1,2})*)\.\s+(\S.*)$/
// Older OCR'd reports often have no paragraph numbers and a garbled author line:
// "~f:_' FAZAL ALI,.J. This election appeal ..." or "FAZL Au J.-This is an appeal ...".
// Name words of 3+ letters (the last may be 2: OCR "FAZL Au" for "FAZL ALI"), then "J." (or "C. J."), then a capital letter.
const OLD_AUTHOR = /(?:^|[\s'.:_~])((?:[A-Z][A-Za-z]{2,}\s+){0,3}[A-Z][A-Za-z]{1,})\s*,?\s*\.?\s*(?:C\.\s*)?J\s*\.\s*[-—–:_]*\s*(?=[A-Z])/

/** A readable reference for a paragraph: its number, or the page of an unnumbered passage. Never an invented number. */
export function paraRef(p: Pick<Para, 'number' | 'page' | 'seq'>): string {
  return p.number ?? `unnumbered, page ${p.page} (#${p.seq})`
}
const FOOTNOTE_LINE = /^(\d{1,3})(?![.,\d])\s+(\S.*)$/   // "4 2026 SCC OnLine SC 1258": number, no dot or comma

interface Line { text: string; page: number }

/**
 * Older reports print margin letters A–H down the side of each page; OCR puts them into the text
 * ("C 5. Denying ...", "... to prevent the accused from A"), sometimes misread as 8, 0 or c.
 */
export function stripMarginLetters(line: string): string {
  let s = line
  s = s.replace(/^[A-H80co]\s*[·.]?\s+(?=\d{1,3}(?:\.\d{1,2})*\.\s)/, '')  // before a paragraph number
  s = s.replace(/^[·'‘`]\s*(?=\d{1,3}(?:\.\d{1,2})*\.\s)/, '')          // OCR specks: "· 65.", "'58."
                                                                         // (double quotes are kept: they open quoted text)
  s = s.replace(/^[B-H8]\s*·?\s+(?=\S)/, '')                          // B–H rarely start a real sentence
  if (s.split(' ').length > 3) s = s.replace(/\s[A-H]$/, '')             // trailing margin letter
  return s
}

function cleanPages(pages: string[]): Line[][] {
  return pages.map((raw, i) => {
    const lines = raw.split('\n')
      .map(l => l.replace(/\s+/g, ' ').trim())
      .filter(l => l.length > 0 && !/^[A-Ha-h0-9·.]$/.test(l))       // lone margin letters / dots
      .filter(l => !PAGE_FURNITURE.some(re => re.test(l)))
      .map(stripMarginLetters)
    while (lines.length && RUNNING_HEADER.some(re => re.test(lines[0]))) lines.shift()
    return lines.map(text => ({ text, page: i + 1 }))
  })
}

/** Is `num` the next paragraph number after `prev`? "2"→"3", "12"→"12.1", "12.1"→"12.2", "12.2"→"13". */
export function isNextNumber(prev: string | null, num: string): boolean {
  const n = num.split('.').map(Number)
  if (prev === null) return n.length === 1 && n[0] === 1
  const p = prev.split('.').map(Number)
  // next sibling at any level of prev (e.g. 12.1 -> 12.2, or 12.1 -> 13)
  for (let depth = p.length; depth >= 1; depth--) {
    if (n.length === depth && n.slice(0, depth - 1).every((v, i) => v === p[i]) && n[depth - 1] === p[depth - 1] + 1) return true
  }
  // first child (e.g. 12 -> 12.1, 12.1 -> 12.1.1)
  return n.length === p.length + 1 && p.every((v, i) => v === n[i]) && n[n.length - 1] === 1
}

/** Join wrapped PDF lines into one paragraph string. A line ending in "-" is joined without a space. */
export function joinLines(lines: string[]): string {
  let out = ''
  for (const l of lines) {
    if (!out) out = l
    else if (out.endsWith('-')) out += l
    else out += ' ' + l
  }
  return out.trim()
}

export function splitJudgment(pages: string[]): Para[] {
  const pageLines = cleanPages(pages)
  const out: Para[] = []
  const push = (section: Section, number: string | null, label: string | null, page: number, lines: string[]) => {
    const text = joinLines(lines)
    if (text) out.push({ seq: out.length, section, number, label, page, text })
  }

  const hasMarker = pageLines.some(ls => ls.some(l => isJudgmentStart(l.text)))
  let mode: 'headnote' | 'judgment' | 'trailer' = hasMarker ? 'headnote' : 'judgment'
  let expectFootnote = 1

  // current open block
  type Block = { section: Section; number: string | null; label: string | null; page: number; lines: string[] }
  let cur: Block | null = null
  let lastNumber: string | null = null
  let opinion: string | null = null      // author of the opinion being read, when the report names one
  const flush = () => { if (cur) push(cur.section, cur.number, cur.label, cur.page, cur.lines); cur = null }

  for (const lines of pageLines) {
    // Footnote block: the first line from which every footnote number is consecutive, counting up from
    // the next expected footnote. Found per page, from the bottom part of the page only.
    let footStart = lines.length
    for (let i = Math.floor(lines.length * 0.4); i < lines.length; i++) {
      const m = lines[i].text.match(FOOTNOTE_LINE)
      if (m && Number(m[1]) === expectFootnote) { footStart = i; break }
    }

    for (let i = 0; i < footStart; i++) {
      const { text, page } = lines[i]
      if (mode === 'headnote' && isJudgmentStart(text)) { flush(); mode = 'judgment'; continue }
      if (mode !== 'trailer' && mode === 'judgment' && TRAILER_START.test(text)) { flush(); mode = 'trailer' }
      if (mode === 'headnote') {
        const heading = HEADNOTE_HEADINGS.find(h => text.replace(/[†*]/g, '').trim().toLowerCase() === h.toLowerCase())
        if (heading) { flush(); cur = { section: 'headnote', number: null, label: heading, page, lines: [] }; continue }
        if (!cur) cur = { section: 'preamble', number: null, label: null, page, lines: [] }
        cur.lines.push(text)
        continue
      }
      if (mode === 'trailer') {
        if (!cur) cur = { section: 'trailer', number: null, label: null, page, lines: [] }
        cur.lines.push(text)
        continue
      }
      // A new opinion ("X, J. 1. ...") restarts numbering at 1; its author becomes the label.
      const author = text.match(AUTHOR_PREFIX)
      const body = author ? text.slice(author[0].length) : text
      const m = body.match(PARA_START)
      if (author && !m && lastNumber === null) {
        // Opinion opens without a number; the next numbered paragraph is "2.", so treat this as 1.
        flush()
        lastNumber = '1'; opinion = author[1]
        cur = { section: 'judgment', number: '1', label: opinion, page, lines: [body] }
      } else if (m && author && m[1] === '1') {
        flush()
        lastNumber = '1'; opinion = author[1]
        cur = { section: 'judgment', number: '1', label: opinion, page, lines: [m[2]] }
      } else if (m && isNextNumber(lastNumber, m[1])) {
        flush()
        lastNumber = m[1]
        cur = { section: 'judgment', number: m[1], label: opinion, page, lines: [m[2]] }
      } else {
        if (!cur) cur = { section: 'preamble', number: null, label: null, page, lines: [] }
        cur.lines.push(text)
      }
    }

    // Footnotes are stored as their own entries, outside the paragraph they interrupt.
    if (footStart < lines.length) {
      const open: Block | null = cur; cur = null
      let foot: { n: number; page: number; lines: string[] } | null = null
      for (let i = footStart; i < lines.length; i++) {
        const m = lines[i].text.match(FOOTNOTE_LINE)
        if (m && Number(m[1]) === expectFootnote) {
          if (foot) push('footnote', null, String(foot.n), foot.page, foot.lines)
          foot = { n: expectFootnote, page: lines[i].page, lines: [m[2]] }
          expectFootnote++
        } else if (foot) foot.lines.push(lines[i].text)
      }
      if (foot) push('footnote', null, String(foot.n), foot.page, foot.lines)
      cur = open
    }
  }
  flush()
  // Re-number seq after footnotes were interleaved.
  const result = moveTrailingHeadings(out.map((p, i) => ({ ...p, seq: i })))
  const court = result.filter(p => p.section === 'judgment')
  if (!court.length) return unnumberedPassages(pageLines) ?? result
  // Some older reports number only the final directions: the Court's reasoning before them is unnumbered and
  // would be lost in the preamble. Split that part into passages too, stopping where paragraph 1 starts.
  const size = (ps: Para[]) => ps.reduce((n, p) => n + p.text.length, 0)
  const preamble = result.filter(p => p.section === 'preamble')
  if (size(preamble) > 8000 && size(preamble) > size(court)) {
    const passages = unnumberedPassages(pageLines, court[0].text.slice(0, 30))
    if (passages) return [...passages, ...result.filter(p => p.section !== 'preamble')].map((p, i) => ({ ...p, seq: i }))
  }
  return result
}

/**
 * Fallback for older reports where no Court paragraph was found: start at the author line and cut the
 * Court's text into passages of about 1,000 characters, ending at a sentence. Passages carry the page
 * they start on and no paragraph number (the report has none).
 */
function unnumberedPassages(pageLines: Line[][], stopAt?: string): Para[] | null {
  const lines = pageLines.flat()
  const total = lines.reduce((n, l) => n + l.text.length, 0)
  let seen = 0, start = -1, author: string | null = null, cut = 0
  // Best signal: "The Judgment of the Court was delivered by AHMADI, CJ." (often mid-line, with OCR specks).
  const DELIVERED = /The\s+(?:Judgment|Order)\W{0,3}\s*of\s+the\s+Court\s+was\s+delivered\s+by\s*:?\s*((?:[A-Z][A-Za-z.]*\s*){1,4}),?\s*(?:C\.?\s*J|J)\.?\s*[-—:]*\s*/
  // Search the joined text (the phrase is often split across PDF lines), then map the end back to its line.
  const starts: number[] = []
  let joined = ''
  for (const l of lines) { starts.push(joined.length); joined += l.text + ' ' }
  const d = joined.match(DELIVERED)
  if (d && joined.length - (d.index! + d[0].length) > 2000) {
    const end = d.index! + d[0].length
    let i = starts.length - 1
    while (i > 0 && starts[i] > end) i--
    if (end - starts[i] >= lines[i].text.length && i + 1 < lines.length) { i++; cut = 0 } else cut = end - starts[i]
    start = i; author = d[1].trim()
  }
  for (let i = 0; i < lines.length && start < 0; i++) {
    const m = lines[i].text.match(OLD_AUTHOR)
    // The Court's text is long: the author line must leave most of the report after it.
    if (m && total - seen > 2000 && seen > 300) { start = i; author = m[1]; cut = m.index! + m[0].length }
    seen += lines[i].text.length
  }
  if (start < 0) return null
  const out: Para[] = []
  const pre = lines.slice(0, start).map(l => l.text)
  const firstRest = lines[start].text.slice(cut)
  pre.push(lines[start].text.slice(0, cut))
  out.push({ seq: 0, section: 'preamble', number: null, label: null, page: lines[0].page, text: joinLines(pre) })
  let buf: string[] = [], page = lines[start].page, size = 0
  const close = () => { const text = joinLines(buf); if (text) out.push({ seq: out.length, section: 'judgment', number: null, label: author, page, text }); buf = []; size = 0 }
  // Old page headers in the middle of the text ("S.C.R. SUPREME COURT REPORTS 227"): dropped so sentences join up.
  const header = /S\.?\s*[C~]\.?\s*R\.?\s*SUPREME\s+COURT\s+.?EPORTS|SUPREME\s+COURT\s+.?EPORTS\s*\[?\d/i
  const rest = [{ text: firstRest, page: lines[start].page }, ...lines.slice(start + 1)]
    .map(l => ({ ...l, text: header.test(l.text) ? l.text.replace(/^.*?(?:SUPREME\s+COURT\s+.?EPORTS)\s*\[?\d*\]?(?:\s*S\.\s*C\.\s*R\.)?\s*/i, '') : l.text }))
  for (const l of rest) {
    if (stopAt && l.text.includes(stopAt)) break   // the numbered paragraphs start here; they are parsed already
    if (!buf.length) page = l.page
    if (l.text) { buf.push(l.text); size += l.text.length }
    // A sentence end, but not "v." in a case name or an initial ("N. P.").
    if ((size >= 900 && /(?<!\bv|\b[A-Z])[.?!:]["'”’)]?$/.test(l.text)) || size >= 2400) close()
  }
  close()
  return out
}

// A section heading printed after a paragraph ("... struck down on the ground of overbreadth. Possibility of an act
// being abused is not a ground to test its validity:") belongs to the next paragraph. Left in place it reads as the
// Court's own conclusion in the wrong paragraph, so it is moved to the start of the next one of the same section.
const TRAILING_HEADING = /([.?!]["'”’)]?)\s+((?:[A-Z(][^.?!:;]{2,140}?)):\s*$/

const LEAD_IN = /\b(?:thus|says?|said|follows?|reads?|under|below|observed|held|provides?|states?|runs|as)\s*$|^\(/i

export function moveTrailingHeadings(paras: Para[]): Para[] {
  const out = paras.map(p => ({ ...p }))
  for (let i = 0; i < out.length; i++) {
    const m = out[i].text.match(TRAILING_HEADING)
    // Only numbered paragraphs, and not a lead-in to a quotation ("It says:", "That section runs thus:").
    if (!m || out[i].number === null || LEAD_IN.test(m[2])) continue
    const next = out.slice(i + 1).find(q => q.section === out[i].section)
    out[i].text = out[i].text.slice(0, m.index! + m[1].length).trimEnd()
    if (next) next.text = `${m[2].trim()}: ${next.text}`
  }
  return out
}
