// The shared "blackboard" memory: the Irys Stateful Swarms pattern, using their own
// MCP server (@iqidis/blackboard-mcp, MIT, https://github.com/dl1683/irys-stateful-swarms).
// One board per judgment. Only findings about public judgment text are written to it,
// never anything from a user's draft.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DATA_DIR } from '../corpus/config.js'
import type { DB } from '../corpus/db.js'

export interface Finding { paragraph: string; content: string; evidence: string; tags: string[] }

/** One entry as the blackboard stores it, trimmed to what the report shows. */
export interface BoardEntry { id: string; paragraph: string; content: string; tags: string[]; createdBy: string; confidence: number; status: string }

export interface Blackboard {
  addFindings(judgment: { path: string; title: string }, worker: string, findings: Finding[]): Promise<void>
  /** The board's entries for one judgment, newest last; null if no board exists yet. */
  entries?(path: string): { boardId: string; entries: BoardEntry[] } | null
  close(): Promise<void>
}

export class McpBlackboard implements Blackboard {
  private client: Promise<Client> | null = null
  constructor(private db: DB, private dir: string = DATA_DIR) {
    db.exec('CREATE TABLE IF NOT EXISTS blackboards (path TEXT PRIMARY KEY, board_id TEXT NOT NULL, document_id TEXT NOT NULL)')
  }

  private connect(): Promise<Client> {
    return this.client ??= (async () => {
      mkdirSync(this.dir, { recursive: true })
      const server = createRequire(import.meta.url).resolve('@iqidis/blackboard-mcp')
      const client = new Client({ name: 'nyayacheck', version: '0.1.0' })
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], cwd: this.dir,
        env: { CLAUDE_PROJECT_DIR: this.dir } }))
      return client
    })()
  }

  private async call(name: string, args: Record<string, unknown>): Promise<string> {
    const res = await (await this.connect()).callTool({ name, arguments: args })
    const text = (res.content as { text?: string }[]).map(c => c.text ?? '').join('')
    if (res.isError || text.startsWith('{"error"')) throw new Error(`${name}: ${text.slice(0, 200)}`)
    return text
  }

  private async board(judgment: { path: string; title: string }): Promise<{ board_id: string; document_id: string }> {
    const known = this.db.prepare('SELECT board_id, document_id FROM blackboards WHERE path = ?').get(judgment.path) as
      { board_id: string; document_id: string } | undefined
    if (known) return known
    const created = await this.call('bb_create', { task: `Read judgment ${judgment.path}: ${judgment.title}` })
    const board_id = created.match(/blackboard ([0-9a-f-]{6,})/i)?.[1]
    if (!board_id) throw new Error('bb_create: no blackboard id in reply')
    const added = await this.call('bb_add_document', { blackboard_id: board_id, name: judgment.path, text: judgment.title })
    const document_id = added.match(/\bdoc_\w+/)?.[0] ?? judgment.path
    this.db.prepare('INSERT INTO blackboards VALUES (?, ?, ?)').run(judgment.path, board_id, document_id)
    return { board_id, document_id }
  }

  async addFindings(judgment: { path: string; title: string }, worker: string, findings: Finding[]): Promise<void> {
    const { board_id, document_id } = await this.board(judgment)
    await this.call('bb_add_entries', {
      blackboard_id: board_id, worker_id: worker,
      entries: findings.map(f => ({ type: 'observation', content: f.content, tags: f.tags,
        source: { document: document_id, section: `para ${f.paragraph}`, evidence: f.evidence } })),
    })
  }

  // The MCP server keeps each board as plain JSON under .blackboard/<id>/state.json ("no database,
  // no hosted service"). Its read tools return formatted text for agents, so the report reads that
  // file directly: same data, no extra process round trip.
  entries(path: string): { boardId: string; entries: BoardEntry[] } | null {
    const known = this.db.prepare('SELECT board_id FROM blackboards WHERE path = ?').get(path) as { board_id: string } | undefined
    if (!known) return null
    const file = join(this.dir, '.blackboard', known.board_id, 'state.json')
    if (!existsSync(file)) return null
    try {
      const state = JSON.parse(readFileSync(file, 'utf8')) as { entries: { id: string; content: string; tags: string[]; created_by: string;
        confidence: number; status: string; source: { section: string } | null }[] }
      return { boardId: known.board_id, entries: state.entries.map(e => ({ id: e.id, paragraph: e.source?.section.replace(/^para\s*/, '') ?? '',
        content: e.content, tags: e.tags, createdBy: e.created_by, confidence: e.confidence, status: e.status })) }
    } catch { return null }
  }

  async close(): Promise<void> {
    if (this.client) await (await this.client).close()
    this.client = null
  }
}
