// Stage 1a: find case citations with regular expressions. No model call, so it is free and repeatable.
// A "mention" is one case as written in the draft: its name (if given) plus the citations next to it.

export interface Mention {
  id: string
  start: number          // character offsets into the input
  end: number
  text: string           // input.slice(start, end)
  name: string | null    // "Arnesh Kumar v. State of Bihar"
  citations: string[]    // ["(2014) 8 SCC 273"]
  linked?: string        // set when the citation was taken from another place in the same document
}

const CITATION = new RegExp([
  String.raw`(?:19|20)\d{2}\s?INSC\s?\d+`,                                    // neutral
  String.raw`(?:19|20)\d{2}\s+SCC\s+On[Ll]ine\s+[A-Z][A-Za-z&]{1,8}\s+\d+`,      // SCC OnLine (SC or a High Court)
  // SCC: "(2019) 5 SCC 1", "(1984)2 SCC 656", "(2020 7 SCC 401)", "1980 Supp SCC 53", "(1994) Supp (3) SCC 5"
  String.raw`\(?(?:1\d|20)\d{2}\)?\s*(?:Supp\.?\s*)?(?:\(?\d{1,2}\)?\s*)?S\.?\s?C\.?\s?C\.?\s*\d+`,  // any 4-digit year, so a garbled one ("1071 (2) SCC 68") is still seen
  // S.C.R.: "[2017] 10 SCR 569", "(1967) 1 SCR 77", "1954 SCR 930", "1985 SCR (2) 122", "1962 Suppl (2) SCR 769", "[1973] Supp. 1 S.C.R. 1"
  String.raw`[\[(]?(?:19|20)\d{2}[\])]?\s*(?:Supp(?:l)?\.?\s*)?(?:\(?\d{1,2}\)?\s*)?S\.?\s?C\.?\s?R\.?\s*(?:\(\d{1,2}\)\s*)?\d+`,
  String.raw`AIR\s+(?:19|20)\d{2}\s+SC\s+\d+`,                                // AIR
  // Outside our coverage, recognised so they are reported as such rather than as "not found":
  String.raw`AIR\s+(?:19|20)\d{2}\s+(?!SC\b)[A-Z][A-Za-z&]{1,8}\s+\d+`,           // AIR, a High Court or the Privy Council
  String.raw`ILR\s*\(?(?:19|20)\d{2}\)?\s*\d*\s*[A-Z][A-Za-z&]{1,8}\s+\d+`,        // Indian Law Reports (High Courts)
  String.raw`\d{1,3}\s+U\.\s?S\.\s+\d+`,                                       // United States Reports
  String.raw`[\[(](?:18|19|20)\d{2}[\])]\s*\d?\s*(?:A\.?C\.?|Q\.?B\.?|K\.?B\.?|W\.?L\.?R\.?|All\s?E\.?R\.?)\s*\d+`, // England and Wales
  String.raw`(?:18|19|20)\d{2}\s+(?:AC|QB|KB)\s+\d+`,
].join('|'), 'g')

const VERSUS = /\s(?:v\.|vs\.?|versus|v)\s/g
// Lower-case words that can sit inside a party name.
const CONNECTORS = new Set(['of', 'and', '&', 'the', '@', 'for', 'through', 'at', 'others', 'other', 'another', 'ors', 'anr', 'ors.', 'anr.'])
// Words ending in "." that do not end a sentence.
const ABBREVIATIONS = new Set(['ltd', 'pvt', 'ors', 'anr', 'co', 'govt', 'mr', 'mrs', 'dr', 'smt', 'shri', 'sri', 'st', 'no',
  'corpn', 'corp', 'inc', 'dept', 'distt', 'commr', 'retd', 'prof', 'asstt', 'assn', 'secy', 'addl', 'jt', 'dy', 'lrs', 'bros', 'mfg', 'cooperative', 'coop', 'u', 'p', 'j', 'k'])
// Capitalised words that introduce a citation but are not part of the name.
const LEAD_IN = /^(?:(?:In|As|See|Per|Also|Following|Relying|Reliance|Placing|The|This|Court|Supreme|Held|Vide|Cf\.?|Further|However|Thus|Similarly|Moreover|Accordingly|Recently|Hon'ble)\s+(?:(?:on|upon|in|by|the|is|placed|held|also)\s+)*)+/

function endsSentence(word: string): boolean {
  if (!word.endsWith('.')) return false
  const bare = word.replace(/[^A-Za-z.]/g, '').replace(/\.$/, '')
  if (bare.length <= 1 || bare.includes('.')) return false   // initials: "V." or "U.P."
  return !ABBREVIATIONS.has(bare.toLowerCase())
}

// Tokens that end a walk back over a name: list numbers ("47.1", "200.", "B.3", "(A)"), "329(b).",
// a lone comma, or the end of an earlier bracketed citation ("646]").
const STOP_TOKEN = /^(?:\d[\d.():a-z]*|[A-Z]\.\d[\d.]*|\((?:[a-hA-H]|[ivxIVX]{1,4}|\d{1,2})\)|[,;:]|.*[\]])$/

function isNameWord(word: string): boolean {
  const bare = word.replace(/^[(\["'“‘]+|[)\]"'”’.,]+$/g, '')
  return CONNECTORS.has(bare) || /^[A-Z0-9]/.test(bare) || bare === ''
}

interface Word { text: string; start: number; end: number }
const words = (s: string, offset: number): Word[] =>
  [...s.matchAll(/\S+/g)].map(m => ({ text: m[0], start: offset + m.index, end: offset + m.index + m[0].length }))

/** Walk backwards from `end` over words that can belong to a name. Returns the start offset, or null. */
function nameStart(input: string, floor: number, end: number): number | null {
  // A name never runs back across a blank line into the previous paragraph.
  const breaks = [...input.slice(floor, end).matchAll(/\n[ \t]*\n/g)]
  if (breaks.length) { const b = breaks.at(-1)!; floor += b.index + b[0].length }
  const list = words(input.slice(floor, end), floor)
  let start: number | null = null
  for (let i = list.length - 1; i >= 0; i--) {
    const w = list[i].text
    if (/[:;?!”"]$/.test(w) || STOP_TOKEN.test(w) || !isNameWord(w)) break
    if (i < list.length - 1 && endsSentence(w)) break
    start = list[i].start
    // "... an FIR (Lalita Kumari v. ...": an unclosed bracket opens the citation, so the name starts inside it.
    if (/^[([]/.test(w) && !/[)\]]/.test(input.slice(start, end))) { start += 1; break }
  }
  if (start === null) return null
  const lead = input.slice(start, end).match(LEAD_IN) ?? input.slice(start, end).match(/^(?:See|see|Also|also|In|in|Vide|vide)\s+/)
  if (lead) start += lead[0].length
  // A name starts with a capital letter, not "of" or "and".
  const trimmed = input.slice(start, end).match(/^(?:(?:of|and|&|the|for|through)\s+)+/)
  if (trimmed) start += trimmed[0].length
  return start < end && /[A-Z]/.test(input.slice(start, end)) ? start : null
}

/** Walk forwards from `begin` to find where the respondent's name ends. */
function nameEnd(input: string, begin: number, ceiling: number): number {
  let end = begin
  for (const w of words(input.slice(begin, ceiling), begin)) {
    // "(5 judges", "(1974)ILLJ489SC", "[AIR": the name has ended and something else starts.
    if (!isNameWord(w.text) || /^[([]\s*(?:\d|AIR\b)/.test(w.text) || /^\[/.test(w.text) || /^\d/.test(w.text)) break
    end = w.end
    if (/[:;?!]$/.test(w.text) || endsSentence(w.text)) break
  }
  // Do not end on punctuation or a connector.
  let s = input.slice(begin, end)
  s = s.replace(/(?:\s+(?:and|of|the|for|through|&))+$/, '')
  s = s.replace(/[,:;]+$/, '')
  if (endsSentence(s.split(/\s+/).pop() ?? '')) s = s.slice(0, -1)
  return begin + s.length
}

export function findMentions(input: string): Mention[] {
  const cites = [...input.matchAll(CITATION)].map(m => ({ start: m.index, end: m.index + m[0].length, text: m[0] }))
  const found: Omit<Mention, 'id' | 'text'>[] = []
  const used = new Set<number>()

  // Gather citations that follow each other ("(2014) 8 SCC 273 : [2014] 8 SCR 128").
  const chain = (first: number): { citations: string[]; end: number } => {
    const citations = [cites[first].text]
    used.add(first)
    let end = cites[first].end
    for (let j = first + 1; j < cites.length && /^\s*[,;:=|]?\s*[([]?\s*$/.test(input.slice(end, cites[j].start)); j++) {
      citations.push(cites[j].text)
      used.add(j)
      end = cites[j].end
    }
    return { citations, end }
  }

  // 1. Names written as "X v. Y".
  for (const m of input.matchAll(VERSUS)) {
    const before = cites.filter(c => c.end <= m.index).at(-1)?.end ?? 0
    const start = nameStart(input, before, m.index)
    if (start === null) continue
    const after = m.index + m[0].length
    const next = cites.findIndex(c => c.start >= after)
    const end = nameEnd(input, after, next === -1 ? input.length : cites[next].start)
    if (end <= after) continue
    const name = input.slice(start, end)
    // Citations attached to this name: only punctuation or a bracket in between.
    if (next !== -1 && !used.has(next) && /^\s*(?:\([^()]{0,30}\)\s*)?(?:[,(:[]\s*)?$/.test(input.slice(end, cites[next].start))) {
      const c = chain(next)
      found.push({ start, end: c.end, name, citations: c.citations })
    } else {
      found.push({ start, end, name, citations: [] })
    }
  }

  // 2. Citations without a "v." name, possibly after a short name ("Pooja Ramesh Singh, 2026 INSC 668").
  for (let i = 0; i < cites.length; i++) {
    if (used.has(i)) continue
    const c = cites[i]
    const floor = i > 0 ? cites[i - 1].end : 0
    const comma = input.slice(floor, c.start).match(/,\s*$/) ?? input.slice(floor, c.start).match(/(?<=[A-Za-z.])\s+$/)
    const nameEndAt = comma ? floor + comma.index! : null
    const start = nameEndAt === null ? null : nameStart(input, floor, nameEndAt)
    const { citations, end } = chain(i)
    found.push(start === null
      ? { start: c.start, end, name: null, citations }
      : { start, end, name: input.slice(start, nameEndAt!), citations })
  }

  // 3. "Kedar Nath Singh (supra)": a short reference back to a case cited earlier in full.
  for (const m of input.matchAll(/((?:[A-Z][\w.'’&-]*\s+){0,5}?[A-Z][\w.'’&-]*)\s*[,(]?\s*\(?\s*supra\s*\)?/g)) {
    const start = m.index + m[0].indexOf(m[1])
    if (found.some(f => f.start <= start && start < f.end)) continue
    found.push({ start, end: m.index + m[0].length, name: m[1], citations: [] })
  }

  // Names can run across PDF line breaks: keep them on one line.
  return linkWithinDocument(found.sort((a, b) => a.start - b.start)
    .map(f => ({ ...f, name: f.name?.replace(/\s+/g, ' ').replace(/^[,;:\s]+/, '') || null })))
    .map((f, i) => ({ id: `c${i + 1}`, ...f, text: input.slice(f.start, f.end) }))
}

const key = (name: string) => name.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const firstParty = (name: string) => key(name.split(/\s(?:v\.?|vs\.?|versus)\s/i)[0])

/**
 * Give a mention with no citation the citation the same case carries elsewhere in the document:
 * "K. Prabhakaran v. P. Jayarajan" next to "K. Prabhakaran v. P. Jayarajan, (2005) 1 SCC 754", or
 * "Kedar Nath Singh (supra)" after "Kedar Nath Singh v. State of Bihar, 1962 Supp (2) SCR 769".
 */
function linkWithinDocument<T extends Omit<Mention, 'id' | 'text'>>(list: T[]): T[] {
  const cited = list.filter(m => m.name && m.citations.length)
  return list.flatMap(m => {
    if (m.citations.length || !m.name) return [m]
    const full = cited.filter(c => key(c.name!) === key(m.name!))
    const short = full.length ? full : cited.filter(c => firstParty(c.name!) === key(m.name!))
    const same = [...new Set(short.map(c => c.citations.join(' | ')))]
    if (same.length === 1) { const c = short[0]; return [{ ...m, name: c.name, citations: c.citations, linked: c.citations[0] }] }
    // A bare "X (supra)" we cannot tie to one earlier citation is not a mention we can check.
    return /supra/i.test(m.name) ? [] : [m]
  })
}
