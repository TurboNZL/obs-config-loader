import { useEffect, useState } from 'react'
import type { ChangeDetail, InstallInfo, RepoInfo } from '../../../electron/api'
import { Card, Chip, Field, KIND_LABEL, KindPanel, Message, Page, plural } from '../ui'
import { ConflictPanel } from '../components/ConflictPanel'
import { ChangesPanel } from '../components/ChangesPanel'
import { PresetPicker } from '../components/PresetPicker'
import { ManagerDialog } from '../components/ManagerDialog'
import { ControlTabButtons } from '../components/SetupSteps'
import { Icon } from '../components/Icon'
import { friendlyFile } from '../components/DiffView'
import { applyPresetTo } from '../lib/applyPreset'
import { Masonry } from '../components/Masonry'
import { Details } from '../components/PresetDetails'
import { InstallTakes } from '../components/InstallTakes'
import { presetLook } from '../lib/look'
import { requestOpenPreset } from '../lib/openPreset'
import { SetupSteps } from '../components/SetupSteps'

export function InstallsPage({ installs, refresh, go, applyRepo }: {
  applyRepo: (dir: string, installId?: string) => void
  installs: InstallInfo[] | null
  refresh: () => Promise<void>
  go: (t: 'import' | 'presets', installId?: string) => void
}) {
  const [msg, setMsg] = useState<string | null>(null)
  const [presets, setPresets] = useState<RepoInfo[]>([])
  const [tick, setTick] = useState(0)
  const [dialog, setDialog] = useState<'get' | 'build' | 'second' | null>(null)
  const loadPresets = () => window.obsLoader.repos.list().then(setPresets).catch(() => setPresets([]))
  useEffect(() => { void loadPresets() }, [])
  const changed = async () => { await refresh(); await loadPresets(); window.dispatchEvent(new Event('obscl:issues')) }
  const reread = async () => { await window.obsLoader.app.refresh(); setTick((n) => n + 1); await changed() }

  const addPortable = async () => {
    const r = await window.obsLoader.installs.addPortable()
    if (r.error) setMsg(r.error)
    else if (r.added) { setMsg(null); await refresh() }
  }

  return (
    <Page
      wide
      title="Installations"
      intro="Every copy of OBS on this computer. Each one follows a preset: change things in OBS as usual, then press the button to add your work to its preset."
    >
      <div className="flex gap-2 flex-wrap">
        <button className="btn px-3 py-1.5 inline-flex items-center gap-2" onClick={addPortable}><Icon name="folder" size={15} /> Add OBS from a folder…</button>
        <button className="btn btn-ghost px-3 py-1.5 inline-flex items-center gap-2" onClick={() => void reread()}><Icon name="refresh" size={15} /> Refresh</button>
      </div>
      {msg && <Message tone="bad">{msg}</Message>}
      {installs === null && <p className="text-muted">Looking for OBS…</p>}
      {installs?.length === 0 && (
        <Message tone="warn">
          No OBS found in the usual places. Install OBS Studio, or add one that lives in its own folder below.
        </Message>
      )}
      <Masonry>
        {installs?.map((i) => <InstallCard key={i.id} i={i} presets={presets} refresh={changed} go={go} applyRepo={applyRepo} tick={tick} />)}
      </Masonry>
      {/* ways to get another OBS: one click each, below the installations that are the everyday place */}
      <h2 className="text-sm font-semibold text-muted pt-2">Get another OBS</h2>
      <div className="flex gap-2 flex-wrap">
        <button className="btn px-3 py-1.5" onClick={() => setDialog('get')}>Install OBS…</button>
        {window.obsLoader.platform !== 'win32' && <button className="btn px-3 py-1.5" onClick={() => setDialog('build')}>Build OBS from source…</button>}
        {installs && installs.length > 0 && <button className="btn px-3 py-1.5" onClick={() => setDialog('second')}>Make a second OBS…</button>}
      </div>
      {dialog === 'get' && <ManagerDialog title="Install OBS" icon="monitor" ariaLabel="Install OBS" onClose={() => setDialog(null)} tabs={[{ id: 'get', label: 'Install', content: <GetObs refresh={refresh} /> }]} />}
      {dialog === 'build' && <ManagerDialog title="Build OBS from source" icon="monitor" ariaLabel="Build OBS from source" onClose={() => setDialog(null)} tabs={[{ id: 'build', label: 'Build', content: <BuildObs refresh={refresh} /> }]} />}
      {dialog === 'second' && installs && <ManagerDialog title="Make a second OBS" icon="monitor" ariaLabel="Make a second OBS" onClose={() => setDialog(null)} tabs={[{ id: 'second', label: 'Second OBS', content: <NewInstance installs={installs} refresh={refresh} onDone={() => setDialog(null)} /> }]} />}
    </Page>
  )
}

type Start = { phase: 'idle' } | { phase: 'starting' } | { phase: 'checking' } | { phase: 'own' } | { phase: 'notown' } | { phase: 'failed'; message: string; command?: string }

function InstallCard({ i, presets, refresh, go, applyRepo, tick }: { i: InstallInfo; presets: RepoInfo[]; refresh: () => Promise<void>; go: (t: 'import' | 'presets', installId?: string) => void; applyRepo: (dir: string, installId?: string) => void; tick: number }) {
  const [adding, setAdding] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [added, setAdded] = useState<{ tone: 'good' | 'warn' | 'bad'; text: string } | null>(null)
  const [sorting, setSorting] = useState(false)
  const [seeing, setSeeing] = useState(false)
  const [managing, setManaging] = useState(false)
  const [picking, setPicking] = useState(false)
  const [tabsTick, setTabsTick] = useState(0)
  // how this OBS stands against its preset: read when the tile is shown, never waited for by the button
  const [live, setLive] = useState<{ changed: string[]; pending: string[]; unsynced: boolean; details: ChangeDetail[]; loader?: { files: string[]; from: string; to: string; obsChanged: string } } | null>(null)
  const check = async () => {
    if (!i.presetPath || !i.configExists) { setLive(null); return }
    const r = await window.obsLoader.repos.live(i.presetPath, i.id, true)
    setLive('error' in r ? null : { changed: r.changed, pending: r.pending ?? [], unsynced: r.unsynced === true, details: r.details ?? [], loader: r.loaderRefresh })
  }
  useEffect(() => { setLive(null); void check() }, [i.id, i.presetPath, i.configExists, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const after = async () => { await refresh(); await check() }
  const addChanges = async () => {
    setAdding(true); setAdded(null)
    const r = await window.obsLoader.installs.addChanges(i.id)
    setAdding(false)
    if (!r.ok) setAdded({ tone: 'bad', text: r.error })
    else if (r.status === 'issue') setAdded({ tone: 'warn', text: `Added what could be added. ${r.issues} thing${r.issues === 1 ? '' : 's'} clash with the preset and need your answer (see the warning above).` })
    else setAdded({ tone: 'good', text: r.status === 'saved' ? `Added your changes to “${i.presetName}”.` : `“${i.presetName}” already has everything from this OBS.` })
    await after()
  }
  const updateFromPreset = async () => {
    if (!i.presetPath) return
    setUpdating(true); setAdded(null)
    const r = await applyPresetTo(i.presetPath, i.presetName ?? 'the preset', i.id, i.label)
    setUpdating(false)
    setAdded({ tone: r.tone, text: r.text })
    await after()
  }
  const choosePreset = async (path: string | null) => {
    setPicking(false)
    if (path) await window.obsLoader.repos.setInstall(path, i.id); else if (i.presetPath) await window.obsLoader.repos.unlink(i.presetPath, i.id)
    setAdded(null); await refresh()
  }
  const [start, setStart] = useState<Start>({ phase: 'idle' })
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [deleteFiles, setDeleteFiles] = useState(false)
  const isInstance = i.kind === 'instance'
  const presetRepo = presets.find((p) => p.path === i.presetPath)

  const launch = async () => {
    setStart({ phase: 'starting' })
    const since = Date.now()
    const r = await window.obsLoader.installs.launch(i.id)
    if (!r.ok) { setStart({ phase: 'failed', message: r.message, command: r.command }); return }
    if (!isInstance) { setStart({ phase: 'idle' }); void refresh(); return }
    // a separate OBS must show up with its own settings folder; if it does not, it is using the main one
    setStart({ phase: 'checking' })
    for (let n = 0; n < 15; n++) {
      await new Promise((res) => setTimeout(res, 2000))
      if ((await window.obsLoader.installs.verify(i.id, since)).usesOwnSettings) { setStart({ phase: 'own' }); void refresh(); return }
    }
    setStart({ phase: 'notown' })
  }

  const changes = live?.changed.length ?? 0, updates = live?.pending.length ?? 0
  // name the scenes and sources themselves, not the file they are kept in
  const ours = () => {
    const out: string[] = []
    for (const d of live?.details ?? []) { if (d.local) continue; if (d.items?.length) out.push(...d.items.map((x) => x.label)); else out.push(friendlyFile(d.file)) }
    const n = [...new Set(out)]
    return n.length > 3 ? `${n.slice(0, 3).join('; ')}; and ${n.length - 3} more` : n.join('; ')
  }
  const names = (files: string[]) => { const n = [...new Set(files.map(friendlyFile))]; return n.length > 3 ? `${n.slice(0, 3).join('; ')}; and ${n.length - 3} more` : n.join('; ') }
  const status = !i.presetPath ? 'Not following a preset yet.'
    : !i.configExists ? 'This OBS has never been opened, so it has no settings yet.'
    : live === null ? 'Checking…'
    : live.unsynced && changes > 0 ? `Never compared with “${i.presetName}” on this computer: they differ in ${plural(changes, 'place')}.`
    : changes > 0 && updates > 0 ? `You have ${plural(changes, 'change')} to add (${ours() || names(live.changed)}), and “${i.presetName}” has ${plural(updates, 'update')} this OBS does not have yet.`
    : changes > 0 ? `You have ${plural(changes, 'change')} to add: ${ours() || names(live.changed)}.`
    : updates > 0 ? `“${i.presetName}” has ${plural(updates, 'update')} this OBS does not have yet: ${names(live.pending)}.`
    : `Up to date with “${i.presetName}”.`

  return (
    <section {...presetLook(presetRepo?.theme)} className="card p-4 space-y-3 min-w-0" aria-label={`Installation ${i.label}`}>
      <div className="flex items-center gap-2">
        <Icon name="monitor" size={18} className="text-muted shrink-0" />
        <h2 className="bt-panel-title font-semibold min-w-0 truncate flex-1" title={i.label}>{i.label}</h2>
        {i.running && <Chip tone="warn">open now</Chip>}
        <button className="btn btn-ghost px-2 py-1 inline-flex items-center gap-1 text-sm shrink-0" aria-label={`Manage ${i.label}`} onClick={() => setManaging(true)}><Icon name="settings" size={15} /> Manage…</button>
      </div>
      <div className="flex gap-1.5 flex-wrap items-center text-xs text-muted">
        <Chip>{isInstance ? `second OBS · made from ${i.baseLabel ?? '?'}` : KIND_LABEL[i.kind] ?? i.kind}</Chip>
        {!i.configExists && <Chip tone="warn">never opened</Chip>}
        {i.custom && !isInstance && <Chip>added by you</Chip>}
        {i.configExists && <span>{plural(i.collections.length, 'scene collection')} · {plural(i.profiles.length, 'profile')}</span>}
      </div>

      {start.phase === 'starting' && <p className="text-sm text-muted">Starting…</p>}
      {start.phase === 'checking' && <p className="text-sm text-muted">Started. Checking that it is using its own settings (about 30 seconds)…</p>}
      {start.phase === 'own' && <Message tone="good">It is open and using its own settings.</Message>}
      {start.phase === 'notown' && (
        <Message tone="warn">
          OBS did not create its own settings folder within 30 seconds. Either it is still starting, or {i.instance?.baseKind === 'flatpak'
            ? 'Flatpak ignored the setting and it opened with your main OBS settings'
            : 'it opened with your main OBS settings'}. Do not import into it until this shows "running with its own settings". Close it and press Start again to re-check.
        </Message>
      )}
      {start.phase === 'failed' && (
        <Message tone="bad">
          {start.message}
          {start.command && <div className="mt-1"><span className="text-xs text-muted">It tried to run:</span> <span className="mono">{start.command}</span></div>}
        </Message>
      )}

      {i.presetPath && (i.presetIssues ?? 0) > 0 && (
        <Message tone="warn">
          The linked preset has an issue: {i.presetIssues} thing{i.presetIssues === 1 ? '' : 's'} changed in two ways and need{i.presetIssues === 1 ? 's' : ''} your answer.
          <div className="mt-1"><button className="btn btn-accent px-3 py-1" onClick={() => setSorting(true)}>Sort it out…</button></div>
        </Message>
      )}

      <div className="flex items-center gap-2 text-sm">
        <Icon name="layers" size={15} className="text-muted shrink-0" />
        <span className="flex-1 min-w-0 truncate">{i.presetName ? <>Preset: <strong>{i.presetName}</strong></> : <span className="text-muted">No preset linked</span>}</span>
        <button className="btn px-2.5 py-1 text-xs" aria-label={`Link ${i.label} to a preset`} onClick={() => setPicking(true)}>{i.presetPath ? 'Change…' : 'Link to a preset…'}</button>
      </div>
      <KindPanel kind="local" icon="drive" title="This OBS and its preset">
        <p className="text-sm">{status}</p>
        {live?.loader && changes === 0 && <p className="text-xs text-muted">OBS Config Loader was updated ({live.loader.from} to {live.loader.to}) and now reads {names(live.loader.files)} differently. OBS itself has not changed since {new Date(live.loader.obsChanged).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, so this is the app, not an edit. “Add my changes” refreshes the preset.</p>}
        {i.presetPath && (changes > 0 || updates > 0) && (
          <button className="btn btn-ghost px-2 py-0.5 text-xs inline-flex items-center gap-1" onClick={() => setSeeing(true)}><Icon name="diff" size={13} /> See what changed</button>
        )}
      </KindPanel>
      {!i.presetPath && <p className="text-xs text-muted">Link a preset, or make one from this OBS under Manage.</p>}
      {added && <Message tone={added.tone}>{added.text}</Message>}

      <div className="space-y-2">
        {(adding || changes > 0 || !!live?.loader) && i.presetPath && i.configExists && <button className="btn btn-accent px-3 py-2 w-full inline-flex items-center justify-center gap-2" disabled={adding} onClick={() => void addChanges()}><Icon name="upload" size={15} />{adding ? 'Adding…' : i.presetName ? `Add my changes to “${i.presetName}”` : 'Add my changes to the preset'}</button>}
        <div className="flex gap-2 flex-wrap">
          {updates > 0 && <button className="btn btn-accent px-3 py-1.5 flex-1 inline-flex items-center justify-center gap-2" disabled={updating || i.running} title={i.running ? 'Close OBS first' : undefined} onClick={() => void updateFromPreset()}><Icon name="download" size={15} />{updating ? 'Updating…' : `Update this OBS from “${i.presetName}”`}</button>}
          {i.launch && <button className="btn px-3 py-1.5 flex-1 inline-flex items-center justify-center gap-2" disabled={start.phase === 'starting' || start.phase === 'checking'} onClick={launch}><Icon name="play" size={15} /> Start OBS</button>}
        </div>
        {i.presetPath && <ControlTabButtons key={tabsTick} presetPath={i.presetPath} installId={i.id} />}
      </div>

      {sorting && i.presetPath && <ConflictPanel presetPath={i.presetPath} presetName={i.presetName ?? 'Preset'} obsName={i.label} onClose={() => setSorting(false)} onDone={() => void after()} />}
      {seeing && i.presetPath && <ChangesPanel presetPath={i.presetPath} presetName={i.presetName ?? 'Preset'} installId={i.id} installLabel={i.label} onClose={() => setSeeing(false)} onDone={(text, tone) => { setAdded({ tone, text }); void after() }} />}
      {picking && <PresetPicker presets={presets} current={i.presetPath} obsName={i.label} onPick={(p) => void choosePreset(p)} onClose={() => setPicking(false)} />}
      {managing && (
        <ManagerDialog title={i.label} icon="monitor" ariaLabel={`Manage ${i.label}`} onClose={() => setManaging(false)} sidebarFooter={i.presetPath ? <button className="btn w-full px-3 py-1.5 text-sm inline-flex items-center justify-center gap-2" onClick={() => { requestOpenPreset(i.presetPath!); setManaging(false); go('presets') }}><Icon name="layers" size={14} /> Edit “{i.presetName}”</button> : undefined} tabs={[
          { id: 'preset', label: 'Preset', icon: 'layers', content: (
            <div className="space-y-4">
              <p className="text-sm">{i.presetName ? <>This OBS uses <strong>{i.presetName}</strong>.</> : 'This OBS does not use a preset yet.'}</p>
              <div className="flex gap-2 flex-wrap">
                <button className="btn px-3 py-1.5" onClick={() => { setManaging(false); setPicking(true) }}>{i.presetPath ? 'Change preset…' : 'Link to a preset…'}</button>
                {i.presetPath && <button className="btn btn-ghost px-3 py-1.5" onClick={() => void choosePreset(null)}>Unlink</button>}
              </div>
              <div className="space-y-1"><h3 className="text-sm font-semibold">Make a new preset from this OBS</h3><p className="text-xs text-muted">Choose what to include, where to keep it and whether to back it up online.</p><button className="btn px-3 py-1.5" disabled={!i.configExists} onClick={() => go('presets', i.id)}>Make a preset from this…</button></div>
            </div>) },
          ...(i.presetPath ? [{ id: 'apply', label: 'Bring the preset in', icon: 'download' as const, content: (
            <div className="space-y-4">
              <p className="text-sm">Put <strong>{i.presetName}</strong> into this OBS. OBS has to be closed.</p>
              <div className="space-y-1"><h3 className="text-sm font-semibold">Everything at once</h3><p className="text-xs text-muted">Replaces what this OBS has with the preset’s version.</p><button className="btn btn-accent px-3 py-1.5" disabled={updating || i.running} onClick={() => { setManaging(false); void updateFromPreset() }}>Replace this OBS with the preset</button></div>
              <div className="space-y-1"><h3 className="text-sm font-semibold">Look first</h3><p className="text-xs text-muted">Go through what would change, and answer anything it needs, before anything is put in.</p><button className="btn px-3 py-1.5" onClick={() => { setManaging(false); applyRepo(i.presetPath!, i.id) }}>Review before applying…</button></div>
            </div>) }] : [{ id: 'apply', label: 'Bring a preset in', icon: 'download' as const, content: <div className="space-y-2"><p className="text-sm text-muted">Link a preset first, or apply a setup file.</p><button className="btn px-3 py-1.5" onClick={() => go('import', i.id)}>Apply a setup file here…</button></div> }]),
          ...(i.presetPath && presetRepo ? [{ id: 'shares', label: 'What it takes from the preset', icon: 'drive' as const, content: <InstallTakes repo={presetRepo} install={i} refresh={refresh} /> }] : []),
          ...(i.presetPath ? [{ id: 'controltabs', label: 'Control tabs', icon: 'play' as const, content: <SetupSteps presetPath={i.presetPath} installId={i.id} authoring onChanged={() => setTabsTick((n) => n + 1)} /> }] : []),
          ...(i.presetPath && presetRepo ? [{ id: 'needs', label: 'What it needs', icon: 'check' as const, content: <Details repo={presetRepo} installId={i.id} refresh={refresh} obsNote notify={(m) => setAdded(m)} part="needs" /> }] : []),
          { id: 'start', label: 'Starting', icon: 'play', content: (
            <div className="space-y-3">
              {i.launch ? <StartOptions id={i.id} /> : <p className="text-sm text-muted">This kind of OBS cannot be started from here.</p>}
            </div>) },
          ...(!isInstance ? [{ id: 'updates', label: 'OBS and plugin updates', icon: 'refresh' as const, content: <UpdateObs id={i.id} running={i.running} refresh={refresh} /> }] : []),
          { id: 'details', label: 'Details', icon: 'info', content: (
            <div className="space-y-3">
              <p className="text-xs text-muted">Where this OBS keeps its settings:</p>
              <p className="mono text-xs break-all">{i.configDir}</p>
              {isInstance && <p className="text-sm text-muted">Plugins you put in <span className="mono">{i.pluginDirs[0]}</span> only load in this OBS.</p>}
              <div className="flex gap-2 flex-wrap">
                <button className="btn px-3 py-1.5" disabled={!i.configExists} onClick={() => window.obsLoader.installs.openFolder(i.id)}>Show its folder</button>
                {isInstance && <button className="btn px-3 py-1.5" onClick={() => window.obsLoader.instances.openPlugins(i.id)}>Show plugins folder</button>}
                {i.custom && <button className="btn btn-ghost px-3 py-1.5" onClick={() => setConfirmRemove(true)}>Remove from this list…</button>}
              </div>
              {confirmRemove && (
                <Message tone="warn">
                  Remove “{i.label}” from the list?
                  {isInstance && <label className="flex items-center gap-2 text-sm mt-1"><input type="checkbox" checked={deleteFiles} onChange={(e) => setDeleteFiles(e.target.checked)} /> Also delete its settings and plugins (cannot be undone)</label>}
                  <div className="mt-2 flex gap-2">
                    <button className="btn btn-accent px-3 py-1" onClick={async () => { if (isInstance) await window.obsLoader.instances.remove(i.id, deleteFiles); else await window.obsLoader.installs.remove(i.id); setConfirmRemove(false); setManaging(false); await refresh() }}>Remove</button>
                    <button className="btn btn-ghost px-3 py-1" onClick={() => setConfirmRemove(false)}>Cancel</button>
                  </div>
                </Message>
              )}
            </div>) },
        ]} />
      )}
    </section>
  )
}

/** Make another OBS with its own settings and plugins (e.g. a light one for everyday and one with heavy plugins). */
function NewInstance({ installs, refresh, onDone }: { installs: InstallInfo[]; refresh: () => Promise<void>; onDone?: () => void }) {
  const bases = installs.filter((i) => i.kind !== 'instance')
  const [baseId, setBaseId] = useState('')
  const [name, setName] = useState('Second OBS')
  const [copy, setCopy] = useState(false) // a fresh OBS by default: nothing of the other one's settings comes along
  const [reason, setReason] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Only a system or Flatpak OBS on Linux can have a second one. Others stay in the list (so the reason can be read) but cannot be picked.
  const canBase = (b: InstallInfo) => window.obsLoader.platform === 'linux' && (b.kind === 'linux-native' || b.kind === 'flatpak')
  useEffect(() => { if (!baseId && (bases.find(canBase) ?? bases[0])) setBaseId((bases.find(canBase) ?? bases[0]).id) }, [installs]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!baseId) return
    void window.obsLoader.instances.support(baseId, name).then((s) => setReason(s.ok ? null : s.reason))
  }, [baseId, name])

  const base = bases.find((b) => b.id === baseId)
  return (
    <Card title="Make a second OBS (with its own plugins)">
      <p className="text-sm text-muted">
        A second copy of the same OBS program that keeps its own scenes, settings and plugins. It starts completely fresh, as if OBS had just been installed: nothing from your other OBS is copied unless you ask for it below. Put a heavy plugin (like a multistream add-on) only in this one, and your everyday OBS stays quick to start. Both can be open at the same time.
      </p>
      {error && <Message tone="bad">{error}</Message>}
      <Field label="Make it from which OBS?">
        <select className="input w-full px-2 py-1.5" value={baseId} onChange={(e) => setBaseId(e.target.value)}>
          {bases.map((b) => <option key={b.id} value={b.id} disabled={!canBase(b)}>{b.label}: {KIND_LABEL[b.kind] ?? b.kind}{canBase(b) ? '' : ' (cannot have a second one)'}</option>)}
        </select>
      </Field>
      {bases.some((b) => !canBase(b)) && <p className="text-xs text-muted">Portable and Snap installs, and every OBS on Windows and macOS, cannot have a second one made here. A portable OBS is already separate from the others: copy its folder to make another.</p>}
      {reason && <Message tone="warn">{reason}</Message>}
      {!reason && base?.kind === 'flatpak' && (
        <Message tone="warn">Flatpak is new ground for this: the app starts it and then checks that it really got its own settings folder, and tells you if it did not.</Message>
      )}
      <Field label="Name"><input className="input w-full px-2 py-1.5" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> <span>Start with a copy of that OBS's scenes and profile instead<span className="block text-xs text-muted">This includes the stream keys saved in them. Plugins are never copied.</span></span></label>
      <button className="btn btn-accent px-4 py-2" disabled={busy || !!reason || !name.trim() || !baseId || !(base && canBase(base))} onClick={async () => {
        setBusy(true); setError(null)
        const r = await window.obsLoader.instances.create({ baseId, name: name.trim(), copySettings: copy })
        setBusy(false)
        if (r.ok) { await refresh(); onDone?.() } else setError(r.error)
      }}>{busy ? 'Making it…' : 'Make it'}</button>
    </Card>
  )
}


/** Extra start options for this OBS: known switches (checked against OBS's own source) and a free line for anything else. */
function StartOptions({ id }: { id: string }) {
  const [state, setState] = useState<{ options: { flags: string[]; custom: string }; flags: { id: string; label: string; help: string }[] } | null>(null)
  useEffect(() => { void window.obsLoader.installs.getLaunch(id).then(setState) }, [id])
  if (!state) return null
  const save = (o: { flags: string[]; custom: string }) => { setState({ ...state, options: o }); void window.obsLoader.installs.setLaunch(id, o) }
  const on = state.options.flags
  return (
    <div className="text-sm">
      <h3 className="font-semibold mb-1">Start options{on.length || state.options.custom ? ` (${on.length + (state.options.custom ? 1 : 0)} on)` : ''}</h3>
      <div className="space-y-1">
        <p className="text-xs text-muted">Used whenever you press “Start OBS” here. These switches are the ones OBS itself understands.</p>
        {state.flags.map((f) => (
          <label key={f.id} className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={on.includes(f.id)} onChange={(e) => save({ ...state.options, flags: e.target.checked ? [...on, f.id] : on.filter((x) => x !== f.id) })} />
            <span>{f.label}{f.help && <span className="text-xs text-muted"> — {f.help}</span>}</span>
          </label>
        ))}
        <label className="block text-xs text-muted pt-1">Anything else (passed on exactly as typed, for example browser-engine switches)</label>
        <input className="input w-full px-2 py-1.5 mono" value={state.options.custom} onChange={(e) => save({ ...state.options, custom: e.target.value })} aria-label="Other start options" placeholder="--some-switch --another=value" />
      </div>
    </div>
  )
}


/** Get OBS without a browser: Windows downloads the portable copy itself; elsewhere the app says what to install. */
function GetObs({ refresh }: { refresh: () => Promise<void> }) {
  const win = window.obsLoader.platform === 'win32'
  const [parent, setParent] = useState('')
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<{ text: string; done?: number; total?: number } | null>(null)
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  useEffect(() => window.obsLoader.installs.onInstallProgress(setProg), [])
  const go = async () => {
    setBusy(true); setMsg(null)
    const r = await window.obsLoader.installs.install(parent || undefined)
    setBusy(false); setProg(null)
    if (r.ok) { setMsg({ tone: 'good', text: `OBS ${r.version} is ready in ${r.root}. It is already in the list below.` }); await refresh() } else setMsg({ tone: 'bad', text: r.error })
  }
  return (
    <>
      <div className="space-y-3">
        {win ? (
          <>
            <p className="text-sm text-muted">Downloads the newest OBS as a portable copy (it keeps its settings inside its own folder, so nothing else on this computer changes). A folder with the same name is never overwritten: a new name is used instead.</p>
            <div className="flex gap-2">
              <input className="input flex-1 px-2 py-1.5" placeholder="Documents (default)" value={parent} onChange={(e) => setParent(e.target.value)} aria-label="Where to put OBS" />
              <button className="btn px-3" onClick={async () => { const p = await window.obsLoader.files.pick('Where should OBS go?', true); if (p) setParent(p) }}>Choose…</button>
            </div>
            <button className="btn btn-accent px-3 py-1.5" disabled={busy} onClick={go}>{busy ? 'Working…' : 'Download OBS'}</button>
            {prog && <p className="text-sm">{prog.text}{prog.total && prog.done ? ` ${Math.round((prog.done / prog.total) * 100)}%` : ''}</p>}
          </>
        ) : (
          <SystemInstall refresh={refresh} />
        )}
        {msg && <Message tone={msg.tone}>{msg.text}</Message>}
      </div>
    </>
  )
}


/** One button per way this computer can install OBS (Flatpak, apt, dnf, snap, Homebrew). Pressing it installs; the system asks for a password itself if it needs one. */
function SystemInstall({ refresh }: { refresh: () => Promise<void> }) {
  const [opts, setOpts] = useState<{ id: string; label: string; explain: string }[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [line, setLine] = useState('')
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  useEffect(() => { void window.obsLoader.installs.systemOptions().then(setOpts) }, [])
  useEffect(() => window.obsLoader.installs.onInstallProgress((p) => setLine(p.text)), [])
  if (!opts) return <p className="text-sm text-muted">Looking at what this computer can install with…</p>
  if (!opts.length) return <Message tone="warn">This computer has no installer the app knows how to use (it looks for Flatpak, apt, dnf, snap or Homebrew). Install OBS Studio from your system’s software store, then press Refresh.</Message>
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Pick a way to install OBS. It starts at once; nothing else on this computer changes.</p>
      {opts.map((o) => (
        <div key={o.id} className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[12rem]"><div className="text-sm font-medium">{o.label}</div><div className="text-xs text-muted">{o.explain}</div></div>
          <button className="btn btn-accent px-3 py-1.5" disabled={!!busy} onClick={async () => {
            setBusy(o.id); setMsg(null); setLine('')
            const r = await window.obsLoader.installs.systemInstall(o.id)
            setBusy(null); setLine('')
            if (r.ok) { setMsg({ tone: 'good', text: r.message }); await refresh() } else setMsg({ tone: 'bad', text: r.error })
          }}>{busy === o.id ? 'Installing…' : 'Install'}</button>
        </div>
      ))}
      {line && <p className="text-sm mono break-all">{line}</p>}
      {msg && <Message tone={msg.tone}>{msg.text}</Message>}
    </div>
  )
}


/** Is there a newer OBS, and update it in one press, whatever kind of OBS this is. */
function UpdateObs({ id, running, refresh }: { id: string; running: boolean; refresh: () => Promise<void> }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof window.obsLoader.installs.updateInfo>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState('')
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  useEffect(() => window.obsLoader.installs.onUpdateProgress((p) => setLine(p.text + (p.total && p.done ? ` ${Math.round((p.done / p.total) * 100)}%` : ''))), [])
  const check = async () => { setBusy(true); setMsg(null); setInfo(await window.obsLoader.installs.updateInfo(id)); setBusy(false) }
  const update = async () => {
    setBusy(true); setMsg(null); setLine('')
    const r = await window.obsLoader.installs.update(id)
    setBusy(false); setLine('')
    setMsg(r.ok ? { tone: 'good', text: r.message } : { tone: 'bad', text: r.error })
    if (r.ok) { setInfo(null); await refresh() }
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 flex-wrap">
        <button className="btn btn-ghost px-3 py-1.5" disabled={busy} onClick={check}>Check for a newer OBS</button>
        {info && info.ok && <span className="text-sm">{info.installed ? `This is OBS ${info.installed}. ` : ''}{info.newer === false ? 'It is up to date.' : `The newest is ${info.latest}.`}</span>}
        {info && info.ok && info.newer !== false && info.method !== 'manual' && <button className="btn btn-accent px-3 py-1.5" disabled={busy || running} onClick={update}>{busy ? 'Updating…' : info.method === 'flatpak' || info.method === 'apt' ? 'Update OBS and plugins' : 'Update OBS'}</button>}
      </div>
      {info && info.ok && info.newer !== false && <p className="text-xs text-muted">{info.explain}{running ? ' Close OBS first.' : ''}</p>}
      {info && info.ok && <p className="text-xs text-muted">{info.method === 'flatpak' ? 'Plugins installed as Flatpak add-ons update together with OBS.' : info.method === 'apt' ? 'Plugins installed from your system’s package list update with OBS. Plugins you put in a folder yourself have to be updated by hand.' : 'This kind of OBS does not update its plugins: a plugin you added yourself has to be replaced with its newer version by hand.'}</p>}
      {info && !info.ok && <Message tone="bad">{info.error}</Message>}
      {line && <p className="text-sm">{line}</p>}
      {msg && <Message tone={msg.tone}>{msg.text}</Message>}
    </div>
  )
}


/** Build OBS from its source: switches that exist in OBS's own build files, your own flags, and the compile errors shown plainly. */
function BuildObs({ refresh }: { refresh: () => Promise<void> }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof window.obsLoader.compile.info>> | null>(null)
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [custom, setCustom] = useState('')
  const [src, setSrc] = useState('')
  const [prefix, setPrefix] = useState('')
  const [type, setType] = useState<'Release' | 'RelWithDebInfo' | 'Debug'>('RelWithDebInfo')
  const [steps, setSteps] = useState<{ id: string; title: string; state: string }[]>([])
  const [lines, setLines] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Awaited<ReturnType<typeof window.obsLoader.compile.run>> | null>(null)
  useEffect(() => { void window.obsLoader.compile.info().then((i) => { setInfo(i); setOn(Object.fromEntries(i.toggles.map((t) => [t.id, t.defaultOn || t.id === 'ENABLE_PORTABLE_CONFIG']))) }) }, [])
  useEffect(() => window.obsLoader.compile.onEvent((m) => {
    if (m.t === 'step') setSteps((l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? { ...x, state: m.state } : x)) : [...l, { id: m.id, title: m.title, state: m.state }]))
    else setLines((l) => [...l.slice(-400), m.line])
  }), [])
  const run = async () => {
    setBusy(true); setRes(null); setSteps([]); setLines([])
    const home = window.obsLoader.homeDir ?? ''
    const r = await window.obsLoader.compile.run({ srcDir: src || `${home}/obs-studio-source`, prefix: prefix || `${home}/OBS Studio (built)`, toggles: on, custom, buildType: type })
    setRes(r); setBusy(false)
    if (r.ok) await refresh()
  }
  if (!info) return null
  return (
    <>
      <div className="space-y-3">
        <p className="text-sm text-muted">Makes an OBS from its source code in its own folder, for when your system has no portable build. It needs build tools and libraries installed first (git, cmake, a compiler, Qt and more): if something is missing, the build stops and the lines below say what.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Where to keep the source<input className="input w-full px-2 py-1.5 mt-1" value={src} placeholder="~/obs-studio-source" onChange={(e) => setSrc(e.target.value)} /></label>
          <label className="text-sm">Where OBS should go<input className="input w-full px-2 py-1.5 mt-1" value={prefix} placeholder="~/OBS Studio (built)" onChange={(e) => setPrefix(e.target.value)} /></label>
        </div>
        <label className="text-sm block">Build type
          <select className="input px-2 py-1.5 ml-2" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="RelWithDebInfo">Normal (recommended)</option><option value="Release">Smallest</option><option value="Debug">For debugging (slow)</option>
          </select>
        </label>
        <div className="space-y-1">
          {info.toggles.map((t) => (
            <label key={t.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={!!on[t.id]} onChange={(e) => setOn({ ...on, [t.id]: e.target.checked })} />
              <span>{t.label}{t.help && <span className="text-xs text-muted"> — {t.help}</span>} <span className="mono text-xs text-muted">{t.id}</span></span>
            </label>
          ))}
        </div>
        <label className="text-sm block">Your own CMake flags
          <input className="input w-full px-2 py-1.5 mono mt-1" value={custom} placeholder="-DENABLE_SOMETHING=ON" onChange={(e) => setCustom(e.target.value)} aria-label="Custom build flags" />
        </label>
        <button className="btn btn-accent px-3 py-1.5" disabled={busy} onClick={run}>{busy ? 'Building…' : 'Build OBS'}</button>
        {steps.map((s) => <p key={s.id} className="text-sm">{s.state === 'ok' ? '✔' : s.state === 'fail' ? '✘' : '…'} {s.title}</p>)}
        {res && res.ok && <Message tone="good">OBS was built in {res.prefix}.{res.added ? ' It is in the list.' : ' Add it with “Add OBS from a folder”.'}</Message>}
        {res && !res.ok && (
          <Message tone="bad">
            {res.error}{res.hint ? ` ${res.hint}` : ''}
            {res.problems && res.problems.length > 0 && <ul className="mono text-xs mt-1 space-y-0.5">{res.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          </Message>
        )}
        {lines.length > 0 && <details><summary className="text-xs cursor-pointer text-muted">Everything it printed ({lines.length} lines)</summary><pre className="cmd mono rounded-theme max-h-64 overflow-auto text-xs">{lines.slice(-300).join('\n')}</pre></details>}
      </div>
    </>
  )
}
