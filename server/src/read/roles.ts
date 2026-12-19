// A rule-based check for paragraphs that open as a lawyer's submission.
// It backs up the model's role tag, because treating counsel's argument as the Court's
// holding is the most common misuse of a citation.

const LEAD = String.raw`(?:\(?[a-z0-9ivx]{1,4}\)\s*)?(?:(?:In addition|Further|Furthermore|Moreover|Alongside|At the foremost|In reply|In response|Per contra|On the other hand|Elaborating (?:this|further))\s*,?\s*)?`
const SAID = String.raw`\b(?:submitted|submits|contended|contends|argued|argues|pointed out|pleaded|urged|defended|asserted)\b`
const WHO = String.raw`(?:(?:Mr|Mrs|Ms|Shri|Smt|Dr|Sri)\.?\s|(?:The\s+)?[Ll]earned\s|He\s|She\s|The (?:[Pp]etitioners?|[Rr]espondents?|[Aa]ppellants?)\s)`

const PATTERNS = [
  new RegExp(`^${LEAD}${WHO}[\\s\\S]{0,160}?${SAID}`, 'i'),
  new RegExp(`^${LEAD}It (?:was|is) (?:thus |further |also )?(?:argued|submitted|contended|urged)\\b`, 'i'),
  new RegExp(`^${LEAD}(?:On the contrary, stand|The contention raised) on behalf of\\b`, 'i'),
  /^The (?:argument|submission)s? of the learned [\s\S]{0,120}?\b(?:is|are) reproduced\b/i,
]

export function looksLikeCounsel(text: string): boolean {
  return PATTERNS.some(p => p.test(text.trimStart()))
}

// A paragraph that opens by recounting the facts: what the Court reports (orders, guidelines, events) is not its view.
const FACTS_OPENING = /^\W*(?:\(?[a-z0-9ivx]{1,4}\)\s*)?(?:We (?:may )?(?:now )?(?:briefly )?(?:deal with|turn to|state|set out|notice) the (?:factual matrix|facts)\b|(?:Briefly (?:stated|put),?\s*)?The (?:brief |relevant |material |admitted )?facts (?:of the case |giving rise to [\s\S]{0,60}?|leading to [\s\S]{0,60}?|in brief |briefly )?(?:are|were|as)\b|The factual (?:matrix|background)\b)/i

export function looksLikeFacts(text: string): boolean {
  return FACTS_OPENING.test(text.trimStart())
}

// Words that show a paragraph is about a lawyer's case at all.
const PARTY = String.raw`(?:plaintiffs?|defendants?|appellants?|respondents?|petitioners?|appellees?)`
const COUNSEL_WORDS = new RegExp(String.raw`\b(?:counsel|submi(?:t|ssion)|contend|contention|argu|plead|urged|on behalf of|appearing for|learned` +
  // A party's case as the Court recounts it: "The stand of the defendants-appellants was ...", "The defendants relied upon ..."
  String.raw`|stand (?:of|taken by) the ${PARTY}|${PARTY}(?:-${PARTY})? (?:relied|claimed|pleaded|took the stand))`, 'i')
// The Court deciding something, anywhere in the paragraph.
const COURT_DECIDES = /\bwe (?:hereby )?(?:direct|hold|declare|reiterate|clarify|deem it|are of the (?:view|opinion)|have no hesitation|answer|set aside|dismiss|allow)\b/i
// The Court speaking for itself.
const COURT_VOICE = /^\W*(?:\(?[a-z0-9ivx]{1,4}\)\s*)?(?:We\b|This Court\b|In our (?:view|opinion)\b|Having (?:heard|considered)\b|For the (?:foregoing |above )?reasons\b|Accordingly\b|Hence\b|Therefore\b)/

/** The model's COUNSEL_ARGUMENT tag is kept only if the paragraph could be counsel's. */
export function counselTagIsPlausible(text: string): boolean {
  if (looksLikeCounsel(text)) return true
  return COUNSEL_WORDS.test(text) && !COURT_VOICE.test(text.trimStart()) && !COURT_DECIDES.test(text)
}
