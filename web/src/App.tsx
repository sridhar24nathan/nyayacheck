import { useRef, useState } from 'react'
import { DEMO_DRAFT } from './demo'
import { Report as ReportView } from './Report'
import type { Report } from './types'

const API = import.meta.env.VITE_API_URL ?? ''
export const DISCLAIMER = 'NyayaCheck is a research aid, not legal advice. Always read the judgment yourself.'

export default function App() {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  async function check() {
    setBusy(true); setError(''); setReport(null)
    try {
      const body = file ? (() => { const f = new FormData(); f.append('file', file); return f })() : JSON.stringify({ text })
      const res = await fetch(`${API}/api/check`, { method: 'POST', body, headers: file ? undefined : { 'Content-Type': 'application/json' } })
      const data = await res.json().catch(() => ({ error: 'The server sent an unreadable reply.' }))
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`)
      setReport(data as Report)
    } catch (e) {
      setError(e instanceof TypeError ? 'Cannot reach the NyayaCheck server. Is it running?' : (e as Error).message)
    } finally { setBusy(false) }
  }

  /** Deep-check one citation that a long document left as "not checked yet", and put the answer in the report. */
  async function checkOne(id: string) {
    if (!report) return
    const res = await fetch(`${API}/api/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: report.text, only: [id] }) })
    const data = await res.json().catch(() => ({ error: 'The server sent an unreadable reply.' }))
    if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`)
    const fresh = (data as Report).results.find(r => r.citation.id === id)
    if (!fresh) throw new Error('That citation could not be checked.')
    setReport(prev => {
      if (!prev) return prev
      const results = prev.results.map(r => r.citation.id === id ? fresh : r)
      const counts = Object.fromEntries(Object.keys(prev.counts).map(l => [l, results.filter(r => r.label === l).length])) as Report['counts']
      return { ...prev, results, counts }
    })
  }

  const ready = !busy && (file !== null || text.trim().length > 0)

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-baseline justify-between gap-4 px-5 py-4">
          <button onClick={() => { setReport(null); setError('') }} className="text-left">
            <span className="font-serif text-2xl font-bold tracking-tight">Nyaya<span className="text-red-700">Check</span></span>
            <span className="ml-3 hidden text-sm text-stone-500 sm:inline">Does the cited judgment actually say that?</span>
          </button>
          <span className="text-xs text-stone-500">Supreme Court of India · English judgments</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-8">
        {!report && (
          <section className="no-print">
            <h1 className="font-serif text-3xl font-semibold leading-tight">Check every citation in your draft against the judgment itself.</h1>
            <p className="mt-2 max-w-3xl text-stone-600">
              Paste a petition, written submission or draft order. NyayaCheck finds each Supreme Court citation, reads the cited judgment,
              and shows the paragraph that supports, or does not support, the point it is cited for.
            </p>

            <div className="mt-6 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
              <label htmlFor="draft" className="text-sm font-medium text-stone-700">Your draft</label>
              <textarea
                id="draft" value={text} disabled={!!file || busy}
                onChange={e => setText(e.target.value)}
                placeholder="e.g. Registration of an FIR is mandatory where the information discloses a cognizable offence: Lalita Kumari v. Govt. of U.P., 2013 INSC 748."
                className="mt-2 h-64 w-full resize-y rounded-lg border border-stone-300 p-3 font-serif text-[15px] leading-relaxed focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/20 disabled:bg-stone-100"
              />
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button onClick={check} disabled={!ready}
                  className="rounded-lg bg-red-800 px-5 py-2.5 font-semibold text-white shadow-sm hover:bg-red-900 disabled:cursor-not-allowed disabled:bg-stone-300">
                  {busy ? 'Checking…' : 'Check citations'}
                </button>
                <input ref={fileInput} type="file" accept=".pdf,.docx,.txt" className="hidden"
                  onChange={e => { setFile(e.target.files?.[0] ?? null); setError('') }} />
                {file ? (
                  <span className="flex items-center gap-2 rounded-lg bg-stone-100 px-3 py-2 text-sm">
                    📄 {file.name}
                    <button onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = '' }}
                      className="font-semibold text-stone-500 hover:text-stone-900" aria-label="Remove file">✕</button>
                  </span>
                ) : (
                  <button onClick={() => fileInput.current?.click()} disabled={busy}
                    className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-medium hover:bg-stone-50">Upload PDF, DOCX or TXT</button>
                )}
                <button onClick={() => { setFile(null); setText(DEMO_DRAFT) }} disabled={busy}
                  className="text-sm font-medium text-red-800 underline-offset-2 hover:underline">Try a sample draft</button>
                <span className="ml-auto text-xs text-stone-500">Your document is not stored or logged.</span>
              </div>
              {busy && (
                <p className="mt-4 text-sm text-stone-600" role="status">
                  Finding citations, reading the judgments and checking each paragraph. This takes 10–60 seconds.
                </p>
              )}
              {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
            </div>

            <ul className="mt-8 grid gap-4 text-sm text-stone-600 sm:grid-cols-3">
              <li><b className="text-stone-900">Reads the whole judgment.</b> Not just whether the case exists, but whether it says what you cite it for.</li>
              <li><b className="text-stone-900">Separates the Court from counsel.</b> A lawyer's argument the Court rejected is never shown as support.</li>
              <li><b className="text-stone-900">Every finding is checkable.</b> Each answer gives a paragraph number and an exact quote, verified by code.</li>
            </ul>
          </section>
        )}

        {report && <ReportView report={report} onNew={() => setReport(null)} onCheck={checkOne} />}
      </main>

      <footer className="no-print border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 font-medium text-stone-800">
            <span aria-hidden="true" className="text-red-800">⚖</span>{DISCLAIMER}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
            <li>Judgments: <a className="underline underline-offset-2 hover:text-stone-800" href="https://github.com/vanga/indian-supreme-court-judgments" target="_blank" rel="noreferrer">Indian Supreme Court Judgments</a> (CC-BY-4.0, Dattam Labs)</li>
            <li>Built on <a className="underline underline-offset-2 hover:text-stone-800" href="https://github.com/dl1683/irys-stateful-swarms" target="_blank" rel="noreferrer">Irys Stateful Swarms</a> (MIT)</li>
            <li>Open source, MIT</li>
          </ul>
        </div>
      </footer>
      <div className="print-footer hidden border-t border-stone-300 bg-white pt-1 text-center text-[9pt] text-stone-600">{DISCLAIMER}</div>
    </div>
  )
}
