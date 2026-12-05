import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ChangeDetail } from '../../../electron/api'
import { Message } from '../ui'
import { ChangeList, friendlyFile } from './DiffView'
import { Icon } from './Icon'
import { MergeBody } from './MergePanel'

/** A popup listing, in OBS's own words, what this OBS has that its preset lacks (and the other way round). No lines of files. */
export function ChangesPanel({ presetPath, presetName, installId, installLabel, onClose, onDone }: {
  presetPath: string; presetName: string; installId: string; installLabel: string; onClose: () => void; onDone: (text: string, tone: 'good' | 'warn' | 'bad') => void
}) {
  const [choosing, setChoosing] = useState(false)
  const [data, setData] = useState<{ details: ChangeDetail[]; files: string[]; pending: string[]; unsynced: boolean } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void window.obsLoader.repos.live(presetPath, installId, true).then((r) => {
      if ('error' in r) { setErr(r.error); return }
      setData({ details: r.details ?? [], files: r.changed, pending: r.pending ?? [], unsynced: r.unsynced === true })
    }).catch((e) => setErr(String(e)))
  }, [presetPath, installId])
  const pend = data ? [...new Set(data.pending.map(friendlyFile))] : []
  return createPortal(
    <div className="modal-backdrop z-50 flex items-center justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-label="What changed" className="card w-full max-w-2xl max-h-full overflow-auto p-4 space-y-3">
        <div className="flex items-start gap-2">
          <h2 className="font-semibold flex-1">{choosing ? 'Choose what to keep' : 'What is different'}</h2>
          <button className="btn btn-ghost px-2 py-0.5" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>
        </div>
        {choosing ? <MergeBody path={presetPath} installId={installId} obsName={installLabel} onBack={() => setChoosing(false)} onClose={onClose} onDone={onDone} /> : <>
        {err && <Message tone="bad">{err}</Message>}
        {!data && !err && <p className="text-sm text-muted">Looking…</p>}
        {data && (
          <>
            {data.unsynced && <p className="text-xs text-muted flex items-center gap-1.5"><Icon name="alert" size={13} /> Never compared before, so this is everything that differs.</p>}
            <section className="space-y-1.5">
              <h3 className="text-sm font-semibold flex items-center gap-2"><Icon name="upload" size={15} className="text-muted" /> Changed in {installLabel} <span className="text-xs font-normal text-muted">added, changed or removed there; “Add my changes” copies this into “{presetName}”</span></h3>
              {data.files.length ? <ChangeList details={data.details} files={data.files} /> : <p className="text-sm text-muted pl-6">Nothing</p>}
            </section>
            <section className="space-y-1.5">
              <h3 className="text-sm font-semibold flex items-center gap-2"><Icon name="download" size={15} className="text-muted" /> In “{presetName}”, not in {installLabel} yet <span className="text-xs font-normal text-muted">comes into {installLabel} when you update it</span></h3>
              {pend.length ? <ul className="space-y-1 pl-1">{pend.map((p) => <li key={p} className="text-sm flex items-center gap-2"><Icon name="plus" size={14} className="shrink-0" style={{ color: 'hsl(var(--good))' }} /><span className="truncate">{p}</span></li>)}</ul> : <p className="text-sm text-muted pl-6">Nothing</p>}
            </section>
          </>
        )}
        <div className="flex gap-2 justify-end">
          {data && data.details.some((d) => !d.local) && <button className="btn px-3 py-1.5" onClick={() => setChoosing(true)}>Choose what to keep…</button>}
          <button className="btn btn-accent px-3 py-1.5" onClick={onClose}>Close</button>
        </div>
        </>}
      </div>
    </div>,
    document.body
  )
}
