// PDF -> plain text, page by page, using pdfjs-dist (no native dependencies).
// Lines are rebuilt from pdfjs text items using their end-of-line flags.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export interface PdfText { pages: string[] }

export async function pdfToText(bytes: Uint8Array): Promise<PdfText> {
  // pdfjs may take ownership of the buffer, so pass a copy.
  const task = getDocument({ data: bytes.slice(), useSystemFonts: false, verbosity: 0 })
  const doc = await task.promise
  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    let out = ''
    for (const item of content.items) {
      if (!('str' in item)) continue
      out += item.str
      if (item.hasEOL) out += '\n'
    }
    pages.push(out)
    page.cleanup()
  }
  await task.destroy()
  return { pages }
}
