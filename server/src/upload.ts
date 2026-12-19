// Turn an uploaded file into plain text. Files stay in memory and are never written to disk,
// so nothing is left behind after the report is made.
import mammoth from 'mammoth'
import { pdfToText } from './corpus/pdftext.js'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const MAX_TEXT_CHARS = 500_000   // long filings are matched in full; deep checks are limited (pipeline GRADE_LIMIT)

export async function fileToText(file: { originalname: string; mimetype: string; buffer: Buffer }): Promise<string> {
  const name = file.originalname.toLowerCase()
  if (name.endsWith('.pdf') || file.mimetype === 'application/pdf') {
    if (file.buffer.subarray(0, 5).toString() !== '%PDF-') throw new UserError('This file is not a valid PDF.')
    return (await pdfToText(new Uint8Array(file.buffer))).pages.join('\n\n')
  }
  if (name.endsWith('.docx')) return (await mammoth.extractRawText({ buffer: file.buffer })).value
  if (name.endsWith('.txt') || file.mimetype.startsWith('text/')) return file.buffer.toString('utf8')
  throw new UserError('Please upload a PDF, DOCX or TXT file.')
}

/** An error whose message is safe and useful to show to the user. */
export class UserError extends Error {}
