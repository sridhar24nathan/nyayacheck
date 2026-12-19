// Pre-read the judgments our test sets cite, at deploy time (npm run corpus:warm, in render.yaml).
// A free Render instance is slow and forgets everything on restart, so a judgment seen for the first time
// can take minutes. Reading these once during the build puts their paragraphs, paragraph labels and the
// sample draft's grades into data/corpus.db, which ships with the deploy.
// Never fails the build: a judgment that cannot be read is skipped and read on demand later.
import { readFileSync } from 'node:fs'
import { openDb } from '../src/corpus/db.js'
import { getJudgment, loadJudgment } from '../src/corpus/judgments.js'
import { GroqLlm, withCache } from '../src/llm/llm.js'
import { checkDocument } from '../src/pipeline.js'
import { tagParagraphs } from '../src/read/tags.js'
import { McpBlackboard } from '../src/blackboard/blackboard.js'

const list = JSON.parse(readFileSync(new URL('./warm-judgments.json', import.meta.url), 'utf8')) as { path: string; neutral_citation: string }[]
const demo = readFileSync(new URL('./warm-demo-draft.txt', import.meta.url), 'utf8')
const db = openDb()
const hasKey = Boolean(process.env.GROQ_API_KEY)
const groq = new GroqLlm()
const llm = withCache(db, groq)
const blackboard = new McpBlackboard(db)
const t0 = Date.now()

for (const j of list) {
  try {
    const row = getJudgment(db, j.path)
    if (!row) { console.warn(`warm: ${j.neutral_citation} not in the index, skipped`); continue }
    const { paras } = await loadJudgment(db, j.path)
    const court = paras.filter(p => p.section === 'judgment')
    if (hasKey) await tagParagraphs({ db, llm, blackboard }, row, paras, court)
    console.log(`warm: ${j.neutral_citation} ${court.length} paragraphs${hasKey ? ' labelled' : ''}`)
  } catch (e) {
    console.warn(`warm: ${j.neutral_citation} skipped: ${(e as Error).message.slice(0, 120)}`)
  }
}
if (hasKey) {
  try {
    const r = await checkDocument({ db, llm, blackboard }, demo.trim())
    console.log(`warm: sample draft graded (${r.results.map(x => x.label).join(', ')})`)
  } catch (e) { console.warn(`warm: sample draft skipped: ${(e as Error).message.slice(0, 120)}`) }
} else console.warn('warm: no GROQ_API_KEY, so paragraphs were not labelled')
await blackboard.close()
console.log(`warm: done in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${groq.calls} Groq calls, ${groq.tokens} tokens`)
