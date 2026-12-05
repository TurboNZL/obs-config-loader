import { useEffect, useState } from 'react'
import type { InstallInfo, PresetOverview, RepoInfo } from '../../../electron/api'
import { Chip, Message } from '../ui'
import { Icon } from './Icon'
import { setSkippedParts, skippedParts } from '../lib/takes'

/**
 * What this OBS takes from its preset: each scene collection and profile can be left out, so a preset can bring scenes but not profiles
 * (or the other way round). Two with the same name are flagged, with a way to remove the extra one.
 */
export function InstallTakes({ repo, install, refresh }: { repo: RepoInfo; install: InstallInfo; refresh: () => Promise<void> }) {
  const [ov, setOv] = useState<PresetOverview | null>(null)
  const [skip, setSkip] = useState<string[]>(() => skippedParts(install.id))
  const [ask, setAsk] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const load = () => window.obsLoader.presets.overview(repo.path).then(setOv).catch(() => setOv(null))
  useEffect(() => { void load() }, [repo.path]) // eslint-disable-line react-hooks/exhaustive-deps
  const flip = (k: string, take: boolean) => { const n = take ? skip.filter((x) => x !== k) : [...skip, k]; setSkip(n); setSkippedParts(install.id, n) }
  if (!ov) return <p className="text-sm text-muted">Looking…</p>
  const twin = (list: { name: string }[], name: string) => list.filter((x) => x.name === name).length > 1
  const remove = async (kind: 'layout' | 'output', id: string, name: string) => {
    const r = await window.obsLoader.presets.removePart({ path: repo.path, kind, id, installId: install.id })
    setAsk(null)
    if (!r.ok) setMsg({ tone: 'bad', text: r.error }); else { setMsg({ tone: 'good', text: r.alsoInObs ? `Removed “${name}” from the preset and from this OBS.` : `Removed “${name}” from the preset.` }); await load(); await refresh() }
  }
  const row = (kind: 'layout' | 'output', id: string, name: string, note: string, dup: boolean, exact: string) => {
    const k = (kind === 'layout' ? 'c:' : 'p:') + id
    return (
      <li key={k} className="py-2 border-t border-line first:border-0">
        <div className="flex items-center gap-3">
          <input type="checkbox" className="kind-local" aria-label={`Take ${kind === 'layout' ? 'scene collection' : 'profile'} ${name} from the preset`} checked={!skip.includes(k)} onChange={(e) => flip(k, e.target.checked)} />
          <Icon name={kind === 'layout' ? 'grid' : 'settings'} size={15} className="text-muted shrink-0" />
          <div className="flex-1 min-w-0"><div className="text-sm truncate">{name} {dup && <Chip tone="warn">same name as another</Chip>}</div><div className="text-xs text-muted">{note}{dup && <> · called “{exact}” in OBS</>}</div></div>
          {dup && ask !== k && <button className="btn btn-ghost px-2 py-0.5 text-xs inline-flex items-center gap-1" onClick={() => setAsk(k)}><Icon name="trash" size={12} /> Remove…</button>}
        </div>
        {ask === k && (
          <div className="mt-2 text-xs space-y-1">
            <p>Remove this one from the preset <b>and delete it from this OBS</b> (OBS must be closed)? The other one called “{name}” stays.</p>
            <div className="flex gap-2"><button className="btn btn-accent px-3 py-1" onClick={() => void remove(kind, id, name)}>Yes, remove it</button><button className="btn px-3 py-1" onClick={() => setAsk(null)}>Keep it</button></div>
          </div>
        )}
      </li>
    )
  }
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold text-sm">What this OBS takes from “{repo.name}”</h3>
        <p className="text-xs text-muted">When the preset is put into this OBS, only the ticked parts come in. Untick a part to keep this OBS’s own version of it. This applies to this OBS only.</p>
      </div>
      {msg && <Message tone={msg.tone}>{msg.text}</Message>}
      <ul>
        {ov.layouts.map((l) => row('layout', l.id, l.name, `scene collection · ${l.scenes} scenes · ${l.sources} sources`, twin(ov.layouts, l.name), l.key))}
        {ov.outputs.map((o) => row('output', o.id, o.name, 'profile (output and stream settings)', twin(ov.outputs, o.name), o.key))}
        {(ov.keys.count > 0 || ov.remoteControl.present) && (
          <li className="py-2 border-t border-line">
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" className="kind-local" aria-label="Take the secret codes from the preset" checked={!skip.includes('keys')} onChange={(e) => flip('keys', e.target.checked)} />
              <Icon name="key" size={15} className="text-muted shrink-0" />
              <span className="flex-1 min-w-0"><span className="text-sm">Secret codes</span><span className="block text-xs text-muted">{[ov.keys.count ? `${ov.keys.count} stream key${ov.keys.count === 1 ? '' : 's'}` : '', ov.remoteControl.present ? 'the remote-control password' : ''].filter(Boolean).join(' and ')}. Untick to keep the ones this OBS already has.</span></span>
            </label>
          </li>
        )}
      </ul>
    </div>
  )
}
