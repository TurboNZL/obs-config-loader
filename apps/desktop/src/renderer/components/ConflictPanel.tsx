import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PresetIssue } from '../../../electron/api'
import { Message } from '../ui'
import { Icon } from './Icon'

type Side = 'preset' | 'obs'

/** The same setting was changed to two different values (the preset's and this OBS's): say what, show both, and let the person pick. */
export function ConflictPanel({ presetPath, presetName, obsName, onClose, onDone }: { presetPath: string; presetName: string; obsName?: string; onClose: () => void; onDone: () => void }) {
  const [issue, setIssue] = useState<PresetIssue | null | undefined>(undefined)
  const [pick, setPick] = useState<Record<string, Side>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const obs = obsName ?? 'OBS'

  useEffect(() => { void window.obsLoader.conflicts.get(presetPath).then((i) => {
    setIssue(i)
    // nothing is chosen for the person: every question starts unanswered
    setPick({})
  }) }, [presetPath])

  const open = (issue?.clashes ?? []).filter((c) => !pick[c.id])
  const resolve = async () => {
    setBusy(true); setErr(null)
    const r = await window.obsLoader.conflicts.resolve(presetPath, pick)
    setBusy(false)
    if (!r.ok) { setErr(r.error); setIssue(await window.obsLoader.conflicts.get(presetPath)); return }
    onDone(); onClose()
  }

  return createPortal(
    <div className="modal-backdrop z-50 flex items-center justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-label="Sort out what clashes" className="card w-full max-w-2xl max-h-full overflow-auto p-4 space-y-3">
        <div className="flex items-start gap-2">
          <h2 className="font-semibold flex-1">“{presetName}”: pick which one to keep</h2>
          <button className="btn btn-ghost px-2 py-0.5" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>
        </div>
        <p className="text-sm">The preset and {obs} each changed the same thing to something different. Everything else was combined already. For each one below, pick the version to keep. The other stays in History.</p>
        {err && <Message tone="bad">{err}</Message>}
        {issue === undefined ? <p className="text-sm text-muted">Loading…</p> : !issue || issue.clashes.length === 0 ? <p className="text-sm">Nothing needs an answer any more.</p> : (
          <ul className="space-y-2" aria-label="Things that clash">
            {issue.clashes.map((c) => (
              <li key={c.id} className="rounded-theme border border-line bg-raised/40 p-2 space-y-1">
                <div className="text-sm font-medium">{c.where || 'A setting'}</div>
                <div className="grid sm:grid-cols-2 gap-2 text-sm">
                  <label className={'rounded-theme border p-2 cursor-pointer ' + (pick[c.id] === 'preset' ? 'border-accent' : 'border-line')}>
                    <span className="flex items-center gap-1.5"><input type="radio" name={c.id} checked={pick[c.id] === 'preset'} onChange={() => setPick({ ...pick, [c.id]: 'preset' })} /> <strong>The preset’s</strong></span>
                    <span className="block mono text-xs text-muted break-all mt-1">{c.ours}</span>
                  </label>
                  <label className={'rounded-theme border p-2 cursor-pointer ' + (pick[c.id] === 'obs' ? 'border-accent' : 'border-line')}>
                    <span className="flex items-center gap-1.5"><input type="radio" name={c.id} checked={pick[c.id] === 'obs'} onChange={() => setPick({ ...pick, [c.id]: 'obs' })} /> <strong>{obs}’s</strong></span>
                    <span className="block mono text-xs text-muted break-all mt-1">{c.theirs}</span>
                  </label>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 justify-end items-center">
          {issue && issue.clashes.length > 0 && <span className="text-xs text-muted mr-auto">{open.length ? `${open.length} not answered yet` : 'All answered'}</span>}
          <button className="btn px-3 py-1.5" onClick={onClose}>Later</button>
          <button className="btn btn-accent px-3 py-1.5" disabled={busy || !issue?.clashes.length || open.length > 0} onClick={() => void resolve()}>{busy ? 'Saving…' : 'Keep these choices'}</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
