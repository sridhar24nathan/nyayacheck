// HTTP API for the web app.
//   POST /api/check  body: { text } as JSON, or a multipart upload with field "file"
//   GET  /api/health
// Privacy: the draft is held in memory only for the request. It is never logged or stored;
// only its length and the citation counts are logged.
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { openDb } from './corpus/db.js'
import { GroqLlm, withCache } from './llm/llm.js'
import { checkDocument } from './pipeline.js'
import { prepareText } from './extract/clean.js'
import { fileToText, MAX_TEXT_CHARS, MAX_UPLOAD_BYTES, UserError } from './upload.js'

const db = openDb()
const groq = new GroqLlm()
const llm = withCache(db, groq)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } })
const app = express()

const allowed = (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',')
app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Vary', 'Origin')
  }
  if (req.method === 'OPTIONS') { res.sendStatus(204); return }
  next()
})

app.get('/api/health', (_req, res) => { res.json({ ok: true, samples: Number(process.env.GRADER_SAMPLES || 1) }) })

// One check at a time: the free Groq tier allows only a few requests per minute.
let busy = false
app.post('/api/check', express.json({ limit: '2mb' }), upload.single('file'), async (req, res, next) => {
  if (busy) { res.status(429).json({ error: 'Another check is running. Please try again in a minute.' }); return }
  busy = true
  try {
    let text: string = req.file ? await fileToText(req.file) : String(req.body?.text ?? '')
    if (req.file) req.file.buffer = Buffer.alloc(0)   // drop the upload as soon as we have the text
    text = prepareText(text).trim()
    // "Check this citation" on a card: the same text, plus the ids to check now.
    const only = Array.isArray(req.body?.only) ? (req.body.only as unknown[]).map(String).slice(0, 5) : undefined
    if (!text) throw new UserError('Paste some text or upload a file first.')
    if (text.length > MAX_TEXT_CHARS) throw new UserError(`Please check at most ${MAX_TEXT_CHARS.toLocaleString()} characters at a time.`)
    const report = await checkDocument({ db, llm }, text, { only })
    console.log(`check: ${text.length} chars, ${report.results.length} citations, ${report.seconds.toFixed(1)} s`)
    res.json({ ...report, text, checkedAt: new Date().toISOString(), samples: Number(process.env.GRADER_SAMPLES || 1) })
  } catch (e) { next(e) } finally { busy = false }
})

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof UserError) { res.status(400).json({ error: err.message }); return }
  if (err instanceof multer.MulterError) { res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 10 MB.' : err.message }); return }
  console.error(`check failed: ${err.message.slice(0, 300)}`)
  res.status(500).json({ error: /Groq/.test(err.message) ? 'The language model service is busy or over its daily limit. Please try again later.' : 'Something went wrong while checking.' })
})

const port = Number(process.env.PORT || 8787)
app.listen(port, () => console.log(`NyayaCheck API on http://localhost:${port}`))
