import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { RepoInfo } from '../../../electron/api'
import { Icon } from './Icon'

/** A popup to choose which preset an OBS uses: a searchable list (the list can get long), with "use none" at the end. */
export function PresetPicker({ presets, current, obsName, onPick, onClose }: { presets: RepoInfo[]; current?: string; obsName: string; onPick: (path: string | null) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => presets.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())), [presets, q])
  return createPortal(
    <div className="modal-backdrop z-50 flex items-center justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-label="Choose a preset" className="card w-full max-w-lg max-h-full flex flex-col p-4 space-y-3">
        <div className="flex items-start gap-2">
          <h2 className="font-semibold flex-1">Link {obsName} to a preset</h2>
          <button className="btn btn-ghost px-2 py-0.5" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>
        </div>
        <p className="text-sm text-muted">This OBS will add its changes to the preset you pick, and can be updated from it.</p>
        {presets.length > 6 && <input className="input w-full px-2 py-1.5" placeholder="Search presets" aria-label="Search presets" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />}
        <ul className="overflow-auto space-y-1 min-h-0" aria-label="Presets">
          {shown.map((p) => (
            <li key={p.path}>
              <button className={'bt-nav w-full text-left px-3 py-2 flex items-center gap-2 ' + (p.path === current ? 'is-active font-semibold' : '')} onClick={() => onPick(p.path)}>
                <Icon name="layers" size={15} className="text-muted shrink-0" />
                <span className="flex-1 truncate">{p.name}</span>
                {p.path === current && <span className="text-xs text-muted">linked now</span>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="text-sm text-muted px-3 py-2">{presets.length === 0 ? 'There are no presets yet. Make one on the Presets tab.' : 'No preset has that name.'}</li>}
        </ul>
        <div className="flex gap-2 justify-end">
          {current && <button className="btn px-3 py-1.5" onClick={() => onPick(null)}>Unlink</button>}
          <button className="btn btn-ghost px-3 py-1.5" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
