import { useEffect, useMemo, useState } from 'react'
import type { ChangeDetail } from '../../../electron/api'
import { Message } from '../ui'
import { friendlyFile, Patch } from './DiffView'
import { Icon } from './Icon'

type Side = 'obs' | 'preset'

/** Parts the preset always takes from OBS (they only list what the other files hold), so there is nothing to choose. */
const FOLLOWS = (f: string) => f === 'manifest.json' || f === 'assets.lock.json'

/**
 * Go through what is different between OBS and the preset one part at a time and choose, for each, whose version the preset keeps.
 * Nothing is saved until the button at the bottom is pressed. What is left on the preset's side stays different from OBS afterwards, and the
 * tile says so ("the preset has updates OBS does not have yet"), so it can still be put into OBS later.
 */
export function MergePanel({ path, installId, obsName, onClose, onDone }: { path: string; installId: string; obsName: string; onClose: () => void; onDone: (text: string, tone: 'good' | 'warn' | 'bad') => void }) {
  const [rows, setRows] = useState<ChangeDetail[] | null>(null)
  const [unsynced, setUnsynced] = useState(false)
  const [pick, setPick] = useState<Record<string, Side>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    void window.obsLoader.repos.live(path, installId, true).then((r) => {
      if ('error' in r) { setErr(r.error); setRows([]); return }
      const list = (r.details ?? []).filter((d) => !d.local && !FOLLOWS(d.file) && !d.file.startsWith('local/'))
      setRows(list); setUnsynced(r.unsynced === true)
      // OBS wins by default. Never compared before: do not delete the preset's parts unless it is asked for.
      const start: Record<string, Side> = {}
      for (const d of list) {
        if (d.items?.length) for (const i of d.items) start[`${d.file}#${i.key}`] = 'obs'
        else start[d.file] = r.unsynced && d.status === 'deleted' ? 'preset' : 'obs'
      }
      setPick(start)
    }).catch((e) => { setErr(String(e)); setRows([]) })
  }, [path, installId])

  const keep = useMemo(() => Object.entries(pick).filter(([, v]) => v === 'preset').map(([k]) => k), [pick])
  const all = (s: Side) => setPick(Object.fromEntries(Object.keys(pick).map((k) => [k, s])))
  const total = Object.keys(pick).length

  const apply = async () => {
    setBusy(true); setErr(null)
    const keepFiles = keep.filter((k) => !k.includes('#'))
    const parts: Record<string, string[]> = {}
    for (const k of keep) { const i = k.indexOf('#'); if (i > 0) (parts[k.slice(0, i)] ??= []).push(k.slice(i + 1)) }
    const r = await window.obsLoader.repos.save(path, installId, false, undefined, true, keepFiles, parts)
    setBusy(false)
    if (r.status === 'error') { setErr(r.message); return }
    if (r.status === 'conflict') { setErr('OBS and the preset changed the same lines in ' + r.conflicts.map(friendlyFile).join(', ') + '. Choose “Keep the preset’s” for those, or use Sync to settle it.'); return }
    if (r.status === 'dirty') { setErr('The preset has changes that are not saved yet. Save them first.'); return }
    const took = total - keep.length
    onDone(keep.length ? `Saved ${took} change${took === 1 ? '' : 's'} from OBS into the preset and kept the preset’s version of ${keep.length}.` : 'Saved OBS into the preset.', 'good')
    onClose()
  }

  const label = (d: ChangeDetail) => d.status === 'added' ? `${obsName} has this; the preset does not` : d.status === 'deleted' ? `The preset has this; ${obsName} does not` : `Different in ${obsName} and in the preset`

  return (
    <div className="modal-backdrop z-50 flex items-center justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-label="Choose what to save, one by one" className="card w-full max-w-2xl max-h-full overflow-auto p-4 space-y-3">
        <div className="flex items-start gap-2">
          <h2 className="font-semibold flex-1">Choose what to save, one by one</h2>
          <button className="btn btn-ghost px-2 py-0.5" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>
        </div>
        <p className="text-sm">For each difference, pick whose version the preset keeps. Nothing changes until you press the button at the bottom, and OBS itself is not touched.</p>
        {unsynced && <Message tone="warn">This preset and {obsName} were never compared on this computer, so they differ in many places. Things only the preset has are set to stay.</Message>}
        {err && <Message tone="bad">{err}</Message>}
        {rows === null ? <p className="text-sm text-muted">Looking at what is different…</p> : rows.length === 0 ? <p className="text-sm">Nothing to choose: OBS and the preset match.</p> : (
          <>
            <div className="flex gap-2 flex-wrap text-xs">
              <button className="btn btn-ghost px-2 py-0.5" onClick={() => all('obs')}>Take all of OBS’s</button>
              <button className="btn btn-ghost px-2 py-0.5" onClick={() => all('preset')}>Keep all of the preset’s</button>
            </div>
            <ul className="space-y-2" aria-label="Differences">
              {rows.map((d) => (
                <li key={d.file} className="rounded-theme border border-line bg-raised/40 p-2 space-y-1">
                  <div className="text-sm font-medium truncate">{friendlyFile(d.file)}</div>
                  {d.items?.length ? (
                    <ul className="space-y-1">
                      {d.items.map((i) => {
                        const k = `${d.file}#${i.key}`
                        return (
                          <li key={k} className="flex items-center gap-3 flex-wrap text-sm" role="radiogroup" aria-label={`Which version of ${i.label}`}>
                            <span className="flex-1 min-w-[10rem]"><span className="text-xs text-muted mr-1">{i.status === 'added' ? `new in ${obsName}` : i.status === 'removed' ? `only in the preset` : 'different'}</span>{i.label}</span>
                            <label className="inline-flex items-center gap-1"><input type="radio" name={k} checked={pick[k] === 'obs'} onChange={() => setPick({ ...pick, [k]: 'obs' })} /> Take OBS’s</label>
                            <label className="inline-flex items-center gap-1"><input type="radio" name={k} checked={pick[k] === 'preset'} onChange={() => setPick({ ...pick, [k]: 'preset' })} /> Keep the preset’s</label>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <>
                      <p className="text-xs text-muted">{label(d)}</p>
                      <div className="flex gap-3 flex-wrap items-center text-sm" role="radiogroup" aria-label={`Which version of ${friendlyFile(d.file)}`}>
                        <label className="inline-flex items-center gap-1"><input type="radio" name={d.file} checked={pick[d.file] === 'obs'} onChange={() => setPick({ ...pick, [d.file]: 'obs' })} /> Take OBS’s</label>
                        <label className="inline-flex items-center gap-1"><input type="radio" name={d.file} checked={pick[d.file] === 'preset'} onChange={() => setPick({ ...pick, [d.file]: 'preset' })} /> Keep the preset’s</label>
                      </div>
                    </>
                  )}
                  {d.patch && <button type="button" className="btn btn-ghost px-2 py-0.5 text-xs" aria-expanded={open === d.file} onClick={() => setOpen(open === d.file ? null : d.file)}>{open === d.file ? 'Hide technical details' : 'Show technical details'}</button>}
                  {open === d.file && d.patch && <Patch text={d.patch} />}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="flex gap-2 justify-end">
          <button className="btn px-3 py-1.5" onClick={onClose}>Cancel</button>
          <button className="btn btn-accent px-3 py-1.5" disabled={busy || !rows?.length} onClick={() => void apply()}>{busy ? 'Saving…' : keep.length ? `Save OBS’s ${total - keep.length}, keep the preset’s ${keep.length}` : 'Save all into the preset'}</button>
        </div>
      </div>
    </div>
  )
}
