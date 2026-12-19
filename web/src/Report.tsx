import { useState } from 'react'
import { DISCLAIMER } from './App'
import { formatDate, LABEL_ORDER, LabelBadge, LABELS, ROLE_TEXT } from './labels'
import type { CitationResult, Label, Report as ReportData, Role } from './types'

export function Report({ report, onNew, onCheck }: { report: ReportData; onNew: () => void; onCheck: (id: string) => Promise<void> }) {
  const [filter, setFilter] = useState<Label | null>(null)
  const results = [...report.results].sort((a, b) => a.citation.start - b.citation.start)
  const shown = filter ? results.filter(r => r.label === filter) : results
  const flagged = results.filter(r => ['NOT_SUPPORTED', 'CONTRADICTED', 'NOT_FOUND'].includes(r.label)).length
  const pending = results.filter(r => r.label === 'NOT_CHECKED').length

  function downloadJson() {
    const blob = new Blob([JSON.stringify({ ...report, disclaimer: DISCLAIMER }, null, 2)], { type: 'application/json' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `nyayacheck-report-${report.checkedAt.slice(0, 10)}.json` })
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <section aria-label="Report">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold">Citation report</h1>
          <p className="mt-1 text-sm text-stone-600">
            {results.length} citation{results.length === 1 ? '' : 's'} checked · {flagged} flagged ·{' '}
            {new Date(report.checkedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {report.seconds.toFixed(0)} s
            {report.samples > 1 && ` · each citation checked ${report.samples} times`}
          </p>
        </div>
        <div className="no-print flex gap-2">
          <button onClick={() => window.print()} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50">Export PDF</button>
          <button onClick={downloadJson} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50">Export JSON</button>
          <button onClick={onNew} className="rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900">New check</button>
        </div>
      </div>

      {/* Summary bar: counts per label; click to filter. */}
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by result">
        {LABEL_ORDER.filter(l => report.counts[l] > 0).map(l => (
          <button key={l} onClick={() => setFilter(filter === l ? null : l)} aria-pressed={filter === l}
            className={`rounded-full transition ${filter && filter !== l ? 'opacity-40' : ''}`}>
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset ${LABELS[l].badge}`}>
              <span aria-hidden="true">{LABELS[l].icon}</span>{LABELS[l].text}
              <span className="rounded-full bg-white/80 px-2 text-xs tabular-nums">{report.counts[l]}</span>
            </span>
          </button>
        ))}
        {filter && <button onClick={() => setFilter(null)} className="no-print text-sm text-stone-500 underline">Show all</button>}
      </div>

      {pending > 0 && (
        <p className="no-print mt-4 rounded-lg bg-stone-100 p-3 text-sm text-stone-700">
          This is a long document. Every citation was matched against the Supreme Court corpus; {pending} found
          judgment{pending === 1 ? ' was' : 's were'} not checked in depth yet, to stay within the free model limit.
          Use “Check this citation” on any card to check it now.
        </p>
      )}

      {results.length === 0 && (
        <p className="mt-8 rounded-xl bg-white p-6 text-stone-600 ring-1 ring-stone-200">
          No Supreme Court citations were found. NyayaCheck looks for case names (“X v. Y”) and neutral, S.C.R., SCC, SCC OnLine and AIR citations.
        </p>
      )}

      <Draft report={report} />

      <ol className="mt-6 space-y-4">
        {shown.map(r => <Card key={r.citation.id} r={r} n={results.indexOf(r) + 1} onCheck={onCheck} />)}
      </ol>
    </section>
  )
}

/** The draft with each citation highlighted in its result colour. Click one to jump to its card. */
function Draft({ report }: { report: ReportData }) {
  const [open, setOpen] = useState(false)
  const cites = [...report.results].sort((a, b) => a.citation.start - b.citation.start)
  const parts: React.ReactNode[] = []
  let at = 0
  cites.forEach((r, i) => {
    if (r.citation.start < at) return
    parts.push(report.text.slice(at, r.citation.start))
    parts.push(
      <a key={r.citation.id} href={`#card-${r.citation.id}`}
        className={`rounded px-0.5 underline decoration-2 underline-offset-2 ${LABELS[r.label].mark}`}
        title={LABELS[r.label].text}>
        {report.text.slice(r.citation.start, r.citation.end)}<sup className="ml-0.5 font-sans text-[10px] font-bold">{i + 1}</sup>
      </a>)
    at = r.citation.end
  })
  parts.push(report.text.slice(at))
  return (
    <details open={open} onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}
      className="no-print mt-6 rounded-xl bg-white ring-1 ring-stone-200">
      <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-stone-700">Show the draft with citations marked</summary>
      <div className="whitespace-pre-wrap border-t border-stone-100 px-5 py-4 font-serif text-[15px] leading-relaxed">{parts}</div>
    </details>
  )
}

function Card({ r, n, onCheck }: { r: CitationResult; n: number; onCheck: (id: string) => Promise<void> }) {
  const [full, setFull] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const g = r.grade
  const p = g?.paragraph
  const label = LABELS[r.label]
  return (
    <li id={`card-${r.citation.id}`} className={`card scroll-mt-6 rounded-xl border-l-4 bg-white p-5 shadow-sm ring-1 ring-stone-200 ${label.bar}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Citation {n}</p>
          <h2 className="mt-0.5 font-serif text-lg font-semibold leading-snug">{r.citation.text}</h2>
        </div>
        <div className="text-right">
          <LabelBadge label={r.label} large />
          <p className="mt-1 max-w-56 text-xs text-stone-500">{label.hint}</p>
        </div>
      </div>

      <dl className="mt-4 space-y-3 text-[15px]">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">Cited for</dt>
          <dd className="mt-0.5 font-serif italic">“{r.citation.proposition}”</dd>
        </div>

        {r.judgment ? (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">Judgment</dt>
            <dd className="mt-0.5">
              {r.judgment.title}
              <span className="text-stone-500"> · {[r.judgment.neutralCitation, formatDate(r.judgment.date)].filter(Boolean).join(' · ')}</span>
              {r.resolution.note && <span className="block text-xs text-stone-500">{r.resolution.note}</span>}
              {r.citation.linked && <span className="block text-xs text-stone-500">Citation taken from where this case is cited in full in your document ({r.citation.linked}).</span>}
            </dd>
          </div>
        ) : (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">{r.label === 'NOT_FOUND' ? 'Why not found' : 'Why not checked'}</dt>
            <dd className="mt-0.5 text-stone-700">{r.resolution.note}</dd>
          </div>
        )}

        {p && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              {p.number ? `Paragraph ${p.number}` : `Unnumbered passage, page ${p.page}`}{p.role && <> · <span className={p.role === 'COUNSEL_ARGUMENT' || p.role === 'DISSENT' ? 'text-red-800' : ''}>{ROLE_TEXT[p.role]}</span></>}
            </dt>
            <dd className="mt-1">
              {g.quote && <blockquote className="border-l-2 border-stone-300 pl-3 font-serif leading-relaxed">“{g.quote}”</blockquote>}
              <button onClick={() => setFull(!full)} className="no-print mt-1 text-xs font-medium text-stone-500 hover:text-stone-900">
                {full ? 'Hide full paragraph' : 'Show full paragraph'}
              </button>
              {full && <p className="mt-1 rounded-lg bg-stone-50 p-3 font-serif text-sm leading-relaxed text-stone-700">{p.text}</p>}
            </dd>
          </div>
        )}

        {g && (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">Reason</dt>
            <dd className="mt-0.5 text-stone-800">{g.reason}</dd>
          </div>
        )}

        {g && g.rules.length > 0 && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <p className="font-semibold">Safety checks applied</p>
            <ul className="mt-1 list-disc pl-5">{g.rules.map(x => <li key={x}>{x.replace(/^R\d: /, '')}</li>)}</ul>
          </div>
        )}

        {g && r.label === 'UNCLEAR' && g.samples.length > 1 && (
          <div className="text-sm">
            <p className="font-semibold text-stone-700">The {g.samples.length} checks gave different answers:</p>
            <ul className="mt-1 space-y-1">
              {g.samples.map((s, i) => <li key={i} className="flex gap-2"><LabelBadge label={s.label} /><span className="text-stone-600">{s.reason}</span></li>)}
            </ul>
          </div>
        )}
      </dl>

      {r.label === 'NOT_CHECKED' && (
        <div className="no-print mt-4">
          <button disabled={checking} onClick={async () => {
            setChecking(true); setCheckError('')
            try { await onCheck(r.citation.id) } catch (e) { setCheckError((e as Error).message) } finally { setChecking(false) }
          }} className="rounded-lg bg-red-800 px-4 py-2 text-sm font-semibold text-white hover:bg-red-900 disabled:bg-stone-300">
            {checking ? 'Reading the judgment…' : 'Check this citation'}
          </button>
          {checkError && <p className="mt-2 text-sm text-red-800" role="alert">{checkError}</p>}
        </div>
      )}

      {r.evidence && r.evidence.paragraphs.length > 0 && <Blackboard evidence={r.evidence} />}

      {r.judgment && (
        <a href={`${r.judgment.pdf}${p ? `#page=${p.page}` : ''}`} target="_blank" rel="noreferrer"
          className="mt-4 inline-block text-sm font-medium text-red-800 underline-offset-2 hover:underline">
          Read the judgment{p ? ` (page ${p.page})` : ''} ↗
        </a>
      )}
    </li>
  )
}

/** What the reading agents wrote to the shared blackboard (Irys Stateful Swarms) for this judgment. */
function Blackboard({ evidence }: { evidence: NonNullable<CitationResult['evidence']> }) {
  const paras = [...evidence.paragraphs].sort((a, b) => Number(b.chosen) - Number(a.chosen))
  const onBoard = paras.filter(p => p.entry).length
  return (
    <details className="no-print mt-4 rounded-lg bg-stone-50 ring-1 ring-stone-200">
      <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-stone-700">
        Blackboard findings: {paras.length} paragraph{paras.length === 1 ? '' : 's'} read
        <span className="font-normal text-stone-500"> · Irys Stateful Swarms{evidence.boardId && <> · board {evidence.boardId}</>}</span>
      </summary>
      <div className="border-t border-stone-200 px-4 py-3 text-sm">
        <p className="text-xs text-stone-500">
          Each paragraph below was retrieved for this claim. A worker model labelled its role and wrote a one-line finding to the
          judgment's shared blackboard, with provenance; the grader then read these. {onBoard < paras.length &&
          `${paras.length - onBoard} paragraph${paras.length - onBoard === 1 ? ' was' : 's were'} labelled from cache before the board existed.`}
        </p>
        <ol className="mt-3 space-y-2">
          {paras.map(p => {
            const boardRole = p.entry?.tags[0] as Role | undefined
            const changed = p.role && boardRole && boardRole !== p.role
            return (
              <li key={p.number} className={`rounded-md p-2.5 ${p.chosen ? 'bg-white ring-1 ring-stone-300' : ''}`}>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{/^unnumbered/.test(p.number) ? p.number : `¶ ${p.number}`}</span>
                  {p.role && <span className={p.role === 'COUNSEL_ARGUMENT' || p.role === 'DISSENT' ? 'text-red-800' : 'text-stone-600'}>{ROLE_TEXT[p.role]}</span>}
                  {p.chosen && <span className="rounded bg-stone-800 px-1.5 text-[11px] font-semibold text-white">used for the result</span>}
                </p>
                {p.summary && <p className="mt-0.5 text-stone-700">{p.summary}</p>}
                {changed && <p className="mt-0.5 text-xs text-amber-800">
                  The model labelled this {ROLE_TEXT[boardRole] ?? boardRole}; NyayaCheck's counsel/Court-voice rule changed it to {ROLE_TEXT[p.role!]}.
                </p>}
                {p.entry && <p className="mt-0.5 font-mono text-[11px] text-stone-500">
                  entry {p.entry.id} · {p.entry.createdBy} · {p.entry.tags.slice(2).join(' ')}
                </p>}
              </li>
            )
          })}
        </ol>
      </div>
    </details>
  )
}
