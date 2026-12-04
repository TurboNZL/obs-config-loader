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
            {data.unsynced && <Message tone="warn">{installLabel} and “{presetName}” have never been compared on this computer, so this is everything that differs between them.</Message>}
            <section className="space-y-1">
              <h3 className="text-sm font-semibold">In {installLabel}, not yet in “{presetName}”</h3>
              {data.files.length ? <ChangeList details={data.details} files={data.files} obsName={installLabel} /> : <p className="text-sm text-muted">Nothing.</p>}
            </section>
            <section className="space-y-1">
              <h3 className="text-sm font-semibold">In “{presetName}”, not yet in {installLabel}</h3>
              {pend.length ? <ul className="text-sm list-disc pl-5">{pend.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-sm text-muted">Nothing.</p>}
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
