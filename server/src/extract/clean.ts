// Clean text taken from a PDF before citations are found. Offsets in the result are what the report uses.
export function prepareText(raw: string): string {
  return raw
    .replace(/\u00ad/g, '')                         // soft hyphens
    .replace(/\bo f\b/g, 'of')                      // letter-spaced "o f" from PDF kerning ("State o f Kerala")
    .replace(/([a-z])-\n([a-z])/g, '$1$2')           // words hyphenated across a line break
}
