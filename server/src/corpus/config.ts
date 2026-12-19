// Paths and dataset locations used by the corpus code.
// The dataset is the "Indian Supreme Court Judgments" open data on AWS
// (CC-BY-4.0, https://github.com/vanga/indian-supreme-court-judgments).
// The bucket is public, so plain HTTPS works without an AWS account.
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))

/** Root data folder (git-ignored). Override with DATA_DIR. */
export const DATA_DIR = path.resolve(here, '../../', process.env.DATA_DIR ?? '../data')

export const METADATA_DIR = path.join(DATA_DIR, 'raw', 'metadata')
export const PDF_DIR = path.join(DATA_DIR, 'raw', 'pdf')
export const DB_PATH = path.join(DATA_DIR, 'corpus.db')

export const BUCKET_URL = 'https://indian-supreme-court-judgments.s3.amazonaws.com'

export const FIRST_YEAR = 1950
export const LAST_YEAR = 2026

export function metadataUrl(year: number): string {
  return `${BUCKET_URL}/metadata/parquet/year=${year}/metadata.parquet`
}

/**
 * Individual English judgment PDF. `judgmentPath` is the dataset's `path` field, e.g. 2026_2_107_127.
 * In the bucket the English file carries an `_EN` suffix (checked Dec 2026; the dataset README omits it).
 */
export function pdfUrl(year: number, judgmentPath: string): string {
  return `${BUCKET_URL}/data/pdf/year=${year}/english/${judgmentPath}_EN.pdf`
}
