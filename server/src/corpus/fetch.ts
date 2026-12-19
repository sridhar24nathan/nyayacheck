// On-demand judgment fetching with a permanent local cache.
// A PDF is downloaded from the public bucket only the first time it is needed;
// every later call reads data/raw/pdf/year=YYYY/<path>.pdf from disk.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { PDF_DIR, pdfUrl } from './config.js'

export function cachedPdfPath(year: number, judgmentPath: string): string {
  return path.join(PDF_DIR, `year=${year}`, `${judgmentPath}.pdf`)
}

export interface FetchResult { bytes: Uint8Array; fromCache: boolean; file: string }

export async function fetchJudgmentPdf(year: number, judgmentPath: string): Promise<FetchResult> {
  if (!/^[0-9A-Za-z_\-]+$/.test(judgmentPath)) throw new Error(`invalid judgment path: ${judgmentPath}`)
  const file = cachedPdfPath(year, judgmentPath)
  if (existsSync(file)) return { bytes: new Uint8Array(readFileSync(file)), fromCache: true, file }

  const res = await fetch(pdfUrl(year, judgmentPath))
  if (!res.ok) throw new Error(`PDF ${judgmentPath} (${year}): HTTP ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error(`PDF ${judgmentPath}: response is not a PDF`)
  }
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, bytes)
  return { bytes, fromCache: false, file }
}
