// Check a file from the command line: npm run check -- path/to/draft.(txt|pdf|docx)
// Prints one line per citation. Needs GROQ_API_KEY in ../.env
import { readFileSync } from 'node:fs'
import { openDb } from '../src/corpus/db.js'
import { GroqLlm, withCache } from '../src/llm/llm.js'
import { checkDocument } from '../src/pipeline.js'
import { prepareText } from '../src/extract/clean.js'
import { fileToText } from '../src/upload.js'

const file = process.argv[2]
if (!file) { console.error('usage: npm run check -- <file.txt> [--json]'); process.exit(1) }
const db = openDb()
const groq = new GroqLlm()
const text = prepareText(await fileToText({ originalname: file, mimetype: '', buffer: readFileSync(file) })).trim()
const report = await checkDocument({ db, llm: withCache(db, groq) }, text)
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
else for (const r of report.results) {
  console.log(`\n${r.label.padEnd(16)} ${r.citation.text.replace(/\s+/g, ' ')}`)
  console.log(`  cited for: ${r.citation.proposition}`)
  if (r.grade?.paragraph) console.log(`  para ${r.grade.paragraph.number ?? `unnumbered, page ${r.grade.paragraph.page}`} (${r.grade.paragraph.role ?? '?'})${r.grade.quote ? `: "${r.grade.quote}"` : ''}`)
  console.log(`  ${r.grade?.reason ?? r.resolution.note}`)
  for (const rule of r.grade?.rules ?? []) console.log(`  ! ${rule}`)
}
console.log(`\n${JSON.stringify(report.counts)} · ${report.seconds.toFixed(1)} s · ${groq.calls} Groq calls, ${groq.tokens} tokens`)
