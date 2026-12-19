// The one place that talks to a language model.
// Every call asks Groq for strict JSON (the reply must match our schema) and can be cached,
// so repeat runs do not spend the daily quota.
import { createHash } from 'node:crypto'
import type { DB } from '../corpus/db.js'

export interface LlmRequest {
  name: string                       // schema name, e.g. "grade"
  model: string
  system: string
  user: string
  schema: Record<string, unknown>    // strict mode: every field required, additionalProperties false
  sample?: number                    // R3: separate cache entry for each repeated sample
  cache?: boolean                    // off for anything that would store the user's document
  maxTokens?: number
}

export interface Llm {
  json<T>(req: LlmRequest): Promise<T>
}

export const MODELS = {
  // Free-tier limits are per model, so the two jobs use different models.
  grader: () => process.env.GROQ_MODEL_GRADER || 'openai/gpt-oss-120b',
  worker: () => process.env.GROQ_MODEL_WORKER || 'openai/gpt-oss-20b',
}

export function cacheKey(req: LlmRequest): string {
  const parts = [req.model, req.system, req.user, req.schema, req.sample ?? 0]
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}

/** Wraps any Llm with a SQLite cache. Only the hash of the prompt is stored, never the prompt. */
export function withCache(db: DB, inner: Llm): Llm {
  db.exec(`CREATE TABLE IF NOT EXISTS llm_cache (key TEXT PRIMARY KEY, name TEXT, model TEXT, response TEXT NOT NULL, created_at TEXT NOT NULL)`)
  return {
    async json<T>(req: LlmRequest): Promise<T> {
      if (req.cache === false) return inner.json<T>(req)
      const key = cacheKey(req)
      const hit = db.prepare('SELECT response FROM llm_cache WHERE key = ?').get(key) as { response: string } | undefined
      if (hit) return JSON.parse(hit.response) as T
      const out = await inner.json<T>(req)
      db.prepare('INSERT OR REPLACE INTO llm_cache VALUES (?, ?, ?, ?, ?)')
        .run(key, req.name, req.model, JSON.stringify(out), new Date().toISOString())
      return out
    },
  }
}

const MAX_WAIT_SECONDS = 90
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export class GroqLlm implements Llm {
  calls = 0
  tokens = 0
  constructor(private apiKey: string | undefined = process.env.GROQ_API_KEY) {}

  async json<T>(req: LlmRequest): Promise<T> {
    if (!this.apiKey) throw new Error('GROQ_API_KEY is not set. Copy .env.example to .env and add your key.')
    const body = {
      model: req.model,
      messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }],
      response_format: { type: 'json_schema', json_schema: { name: req.name, strict: true, schema: req.schema } },
      temperature: 0.2,
      seed: req.sample ?? 0,
      reasoning_effort: 'low',
      include_reasoning: false,
      max_completion_tokens: req.maxTokens ?? 2000,
    }
    for (let attempt = 1; ; attempt++) {
      let res: Response
      try {
        res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(120_000),
        })
      } catch (e) {
        // Dropped connection or timeout: wait and try again a few times.
        if (attempt >= 4) throw new Error(`Groq ${req.name} call failed: network error (${(e as Error).message})`)
        await sleep(2000 * attempt)
        continue
      }
      if (res.ok) {
        const data = await res.json() as { choices: { message: { content: string } }[]; usage?: { total_tokens?: number } }
        this.calls++
        this.tokens += data.usage?.total_tokens ?? 0
        return JSON.parse(data.choices[0].message.content) as T
      }
      // Rate limit or server error: wait and retry. A long wait means the daily limit is used up.
      const wait = Number(res.headers.get('retry-after') ?? 2 ** attempt)
      const detail = res.status === 400 ? await res.clone().text().catch(() => '') : ''
      // Strict mode can still reject a generation that broke the schema; trying again usually works.
      const badGeneration = res.status === 400 && /does not match the expected schema|failed_generation|could not be parsed|Parsing failed|Failed to generate JSON/.test(detail) && attempt < 4
      // A retry with the same seed returns the same broken answer, so change the seed for the next try.
      if (badGeneration) body.seed = (req.sample ?? 0) + 1000 * attempt
      const retryable = res.status === 429 || res.status >= 500 || badGeneration
      if (!retryable || attempt >= 6 || wait > MAX_WAIT_SECONDS) {
        const detail = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? ''
        throw new Error(`Groq ${req.name} call failed (${res.status}). ${detail.slice(0, 300)}`)
      }
      await sleep((wait + 0.5) * 1000)
    }
  }
}

/** Uploaded and judgment text is data. Remove anything that could close our wrapper tags. */
export function asData(tag: string, text: string): string {
  return `<${tag}>\n${text.replace(new RegExp(`</?\\s*${tag}[^>]*>`, 'gi'), ' ')}\n</${tag}>`
}
