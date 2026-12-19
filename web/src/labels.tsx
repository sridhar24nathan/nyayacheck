// How each label looks. Colour is never the only signal: every label also has an icon and words.
import type { Label, Role } from './types'

export const LABEL_ORDER: Label[] = ['NOT_SUPPORTED', 'CONTRADICTED', 'NOT_FOUND', 'PARTLY_SUPPORTED', 'UNCLEAR', 'OUTSIDE_COVERAGE', 'NOT_CHECKED', 'SUPPORTED']

export const LABELS: Record<Label, { text: string; hint: string; icon: string; badge: string; mark: string; bar: string }> = {
  SUPPORTED:        { text: 'Supported',        icon: '✓', hint: 'The Court states this point.',
    badge: 'bg-emerald-50 text-emerald-800 ring-emerald-600/30', mark: 'bg-emerald-100 decoration-emerald-600', bar: 'border-l-emerald-600' },
  PARTLY_SUPPORTED: { text: 'Partly supported', icon: '◐', hint: 'Part of the claim is stated; part is overstated or missing.',
    badge: 'bg-amber-50 text-amber-900 ring-amber-600/40', mark: 'bg-amber-100 decoration-amber-600', bar: 'border-l-amber-500' },
  NOT_SUPPORTED:    { text: 'Not supported',    icon: '✕', hint: 'The judgment does not state this point.',
    badge: 'bg-red-50 text-red-800 ring-red-600/30', mark: 'bg-red-100 decoration-red-600', bar: 'border-l-red-600' },
  CONTRADICTED:     { text: 'Contradicted',     icon: '⊘', hint: 'The Court says the opposite.',
    badge: 'bg-rose-100 text-rose-900 ring-rose-700/40', mark: 'bg-rose-200 decoration-rose-700', bar: 'border-l-rose-800' },
  NOT_FOUND:        { text: 'Not found',        icon: '?', hint: 'No matching Supreme Court judgment in our corpus.',
    badge: 'bg-slate-100 text-slate-800 ring-slate-500/30', mark: 'bg-slate-200 decoration-slate-600', bar: 'border-l-slate-500' },
  OUTSIDE_COVERAGE: { text: 'Outside coverage', icon: '↗', hint: 'A High Court or foreign judgment. We check Supreme Court of India judgments only.',
    badge: 'bg-sky-50 text-sky-900 ring-sky-600/30', mark: 'bg-sky-100 decoration-sky-600', bar: 'border-l-sky-500' },
  NOT_CHECKED:      { text: 'Not checked yet',  icon: '…', hint: 'The judgment exists. Check it to see whether it supports the point.',
    badge: 'bg-stone-100 text-stone-700 ring-stone-400/40', mark: 'bg-stone-200 decoration-stone-500', bar: 'border-l-stone-400' },
  UNCLEAR:          { text: 'Unclear',          icon: '!', hint: 'The check could not be verified. Read the judgment.',
    badge: 'bg-violet-50 text-violet-800 ring-violet-600/30', mark: 'bg-violet-100 decoration-violet-600', bar: 'border-l-violet-500' },
}

export const ROLE_TEXT: Record<Role, string> = {
  FACTS: 'Facts', COUNSEL_ARGUMENT: "Counsel's argument", ISSUE: 'Issue', ANALYSIS: "Court's analysis",
  HOLDING: "Court's holding", OBITER: 'Obiter', DISSENT: 'Dissent',
}

export function LabelBadge({ label, large = false }: { label: Label; large?: boolean }) {
  const l = LABELS[label]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ring-inset ${l.badge} ${large ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'}`}>
      <span aria-hidden="true">{l.icon}</span>{l.text}
    </span>
  )
}

export function formatDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}
