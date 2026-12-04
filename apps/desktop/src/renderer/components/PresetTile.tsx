import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AssetNeed, GithubState, InstallInfo, LogEntry, OnlineComparison, PresetOverview, RenamedFile, RepoInfo } from '../../../electron/api'
import { Chip, Choice, Field, IconButton, Message, plural, size } from '../ui'
import { Icon } from './Icon'
import { friendlyFile } from './DiffView'
import { ExportPanel } from './ExportPanel'
import { ConflictPanel } from './ConflictPanel'
import { applyPresetTo } from '../lib/applyPreset'
import themes from '../../../../../vendor/turbothemes/dist/themes.json'

const PALETTES = (themes as { palettes: { id: string; label: string; mode: string }[] }).palettes
import { StoragePanel } from './StoragePanel'
import { Details, RenameOnline, type Msg } from './PresetDetails'
import { OwnerPick } from './OwnerPick'
import { SetupSteps } from './SetupSteps'

/** Clashes in words (“Scene “Minecraft” › Source “Game”: capture window”), without the name of the file they are in. */
const clashWords = (c?: { where: string }[]) => (c ?? []).map((x) => x.where.replace(/^[^:]+\.json: /, ''))

/**
 * One preset as a small tile: what is in it, which OBS installations follow it, and how it stands against GitHub.
 * Everything about an OBS and its preset (what changed, adding changes, updating) lives on the Installations tab.
 */
export function PresetTile({ repo, installs, gh, refresh, patch, apply, go, notify, onWide, tick }: {
  repo: RepoInfo; installs: InstallInfo[]; gh: GithubState; refresh: () => Promise<void>
  /** Replace just this preset's entry (after asking GitHub), without re-reading everything else. */
  patch: (r: RepoInfo) => void
  apply: (dir: string, installId?: string) => void; go: (t: 'settings' | 'import') => void; notify: (m: Msg) => void
  wide?: boolean; onWide: (on: boolean) => void
  /** Goes up when the person presses Refresh: look at everything again. */
  tick?: number
}) {
  const st = repo.status
  const users = installs.filter((i) => i.presetPath === repo.path)
  const usable = installs.filter((i) => i.configExists)
  const primary = users.find((i) => i.configExists)
  const linkedId = primary?.id
  const obsName = primary?.label ?? 'OBS'
  const [sorting, setSorting] = useState(false)
  const [resetAsk, setResetAsk] = useState(false)
  const [applyTo, setApplyTo] = useState('')
  const [msg, setMsg] = useState<Msg | null>(null)
  const [log, setLog] = useState<LogEntry[] | null>(null)
  const [needs, setNeeds] = useState<AssetNeed[]>([])
  const [ov, setOv] = useState<PresetOverview | null>(null)
  const [busy, setBusy] = useState(false)
  const [remoteUrl, setRemoteUrl] = useState('')
  const [editRemote, setEditRemote] = useState(false)
  const [priv, setPriv] = useState(true)
  const [org, setOrg] = useState('')
  const [open, setOpen] = useState(false)
  const [ghName, setGhName] = useState(repo.name.replace(/^obs-config-/i, ''))
  const pane = useRef<HTMLDivElement>(null)
  // scroll the popup's own content: scrollIntoView also moves the page and the popup with it (History & more pushed the popup out of the window)
  const jump = (id: string) => { const box = pane.current; const el = document.getElementById(id); if (box && el) box.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' }) }
  const [exporting, setExporting] = useState(false)
  const online = !!repo.remoteUrl
  const resetToCloud = async () => {
    setBusy(true); setMsg(null)
    try {
      const c = await window.obsLoader.repos.check(repo.path); patch(c.repo)
      const r = await window.obsLoader.repos.useOnline(repo.path)
      if (!r.ok) { setMsg({ tone: 'bad', text: r.error }); return }
      setResetAsk(false); setOpen(false)
      notify({ tone: 'good', text: `“${repo.name}” now matches its GitHub copy.` })
      await refresh()
    } finally { setBusy(false) }
  }

  const loadOverview = () => window.obsLoader.presets.overview(repo.path).then(setOv).catch(() => setOv(null))
  useEffect(() => { void loadOverview() }, [repo.path, st.commits, st.dirtyFiles.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onWide(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void window.obsLoader.repos.needs(repo.path).then(setNeeds).catch(() => setNeeds([])) }, [repo.path, st.behind, tick])
  // a file renamed outside the app is the same file: say so, instead of asking for it again
  const [renamed, setRenamed] = useState<RenamedFile[]>([])
  useEffect(() => { void window.obsLoader.repos.renamed(repo.path).then(setRenamed).catch(() => setRenamed([])) }, [repo.path, st.behind, st.commits, tick])
  const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p
  const useNewName = async (r: RenamedFile) => {
    const res = await window.obsLoader.repos.acceptRename(repo.path, r.id, r.to, linkedId)
    if (!res.ok) { setMsg({ tone: 'bad', text: res.error }); return }
    setRenamed(await window.obsLoader.repos.renamed(repo.path)); setNeeds(await window.obsLoader.repos.needs(repo.path))
    setMsg({ tone: 'good', text: res.obsRunning ? `Noted: “${baseName(r.from)}” is now “${baseName(r.to)}”. OBS is open, so close it and press the button again to point OBS at the new name.` : res.fixedInObs > 0 ? `Noted, and OBS now uses “${baseName(r.to)}”.` : `Noted: “${baseName(r.from)}” is now “${baseName(r.to)}”.` })
  }

  // an online preset asks what is new when it is shown, so "newer version online" is true and not last time's guess
  const [checked, setChecked] = useState(false)
  const [cmp, setCmp] = useState<OnlineComparison | null>(null)
  // a sync that met a real clash with GitHub: the latest update on each side is shown, and one is chosen for the clashing parts
  const [clash, setClash] = useState<{ files: string[]; clashes?: string[]; cmp: OnlineComparison | null } | null>(null)
  useEffect(() => { if (online) void window.obsLoader.repos.check(repo.path).then((r) => { setChecked(true); patch(r.repo) }); else setChecked(true) }, [repo.path, online, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (online && checked && (st.behind > 0 || st.ahead > 0)) void window.obsLoader.repos.compare(repo.path).then(setCmp); else setCmp(null) }, [online, checked, st.behind, st.ahead, repo.path])
  useEffect(() => { const h = () => setOpen(false); window.addEventListener('obscl:script-opened', h); return () => window.removeEventListener('obscl:script-opened', h) }, [])

  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState('')
  const renameHere = async () => {
    setBusy(true)
    const r = await window.obsLoader.presets.rename({ path: repo.path, kind: 'preset', to: newName })
    setBusy(false)
    if (!r.ok) { notify({ tone: 'bad', text: r.error }); return }
    setRenaming(false)
    notify({ tone: 'good', text: `Renamed to “${newName.trim()}”.${repo.online ? ' The GitHub copy keeps its own name: rename it under the details if you want them to match.' : ''}` })
    await refresh()
  }

  const ghLine = !online ? 'Only on this computer.'
    : !checked ? 'Asking GitHub…'
    : st.ahead > 0 && st.behind > 0 ? 'Both this computer and GitHub have changed.'
    : st.behind > 0 ? `GitHub has ${plural(st.behind, 'newer change')} to get.`
    : st.ahead > 0 ? `${plural(st.ahead, 'save')} not uploaded yet.`
    : 'Same as GitHub.'

  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { setMsg({ tone: 'bad', text: (e as Error).message }) } setBusy(false); await refresh() }

  /**
   * Preset <-> GitHub only: get what is new there (combined with this computer's, no question unless the very same thing was changed two
   * ways), then upload. OBS is not involved: an installation follows its preset from the Installations tab.
   */
  const sync = async (choice?: 'mine' | 'theirs') => {
    setBusy(true); setMsg(null); setClash(null)
    const did: string[] = []
    try {
      const c = await window.obsLoader.repos.check(repo.path); patch(c.repo)
      let stop = false
      if (c.repo.status.behind > 0) {
        const p = await window.obsLoader.repos.pull(repo.path, choice === 'mine' ? 'keep-mine' : choice === 'theirs' ? 'keep-theirs' : 'abort')
        if (p.status === 'conflict') { setClash({ files: p.conflicts, clashes: clashWords(p.clashes), cmp: await window.obsLoader.repos.compare(repo.path) }); stop = true }
        else if (p.status === 'error') { setMsg({ tone: 'bad', text: p.message }); stop = true }
        else if (p.status === 'dirty') { setMsg({ tone: 'warn', text: `Some files in the preset were changed by hand (${p.files.length}). Press “Add my changes” on the Installations tab first, so they are kept.` }); stop = true }
        else if (p.status === 'updated') did.push('got the newest from GitHub')
      }
      if (!stop) {
        const u = await window.obsLoader.repos.push(repo.path)
        if (u.status === 'pushed') did.push('uploaded to GitHub')
        else if (u.status === 'error') { setMsg({ tone: 'bad', text: u.rejected ? 'GitHub changed again while syncing. Press the button once more.' : u.message }); stop = true }
      }
      if (!stop) setMsg({ tone: 'good', text: did.length ? `Synced: ${did.join(', ')}.${did.includes('got the newest from GitHub') && users.length ? ' Installations that follow this preset can now take the updates (Installations tab).' : ''}` : 'Already in sync with GitHub.' })
    } catch (e) { setMsg({ tone: 'bad', text: (e as Error).message }) }
    setBusy(false)
    await refresh()
  }
  // a repository with that name is already on GitHub: the person may want exactly that one (say, an organisation's) to hold this preset
  const [replaceAsk, setReplaceAsk] = useState(false)
  const toggleOnline = (on: boolean, replace = false) => run(async () => {
    const r = await window.obsLoader.presets.setOnline(repo.path, on, ghName.trim() || repo.name, priv, org || undefined, replace)
    setReplaceAsk(false)
    if (r.ok) setMsg({ tone: 'good', text: on ? (r.url ? `Backed up online at ${r.url}.` : 'Backed up online.') : 'Online backup is off for this preset. What is already on GitHub stays there.' })
    else if (on && !replace && /already (has|have) a repository called/.test(r.error)) { setMsg(null); setReplaceAsk(true) }
    else setMsg({ tone: 'warn', text: r.error })
  })
  const saveRemote = () => run(async () => {
    const r = await window.obsLoader.repos.setRemote(repo.path, remoteUrl)
    if (r.ok) { setEditRemote(false); setRemoteUrl(''); setMsg({ tone: 'good', text: 'Address saved. Use Upload to send it.' }) } else setMsg({ tone: 'bad', text: r.error })
  })
  /** A preset nobody follows yet: put it into the only OBS there is (or ask which), and let that OBS follow it when it follows nothing. */
  const applyNow = async () => {
    if (usable.length !== 1) { apply(repo.path); return }
    const t = usable[0]
    setBusy(true); setMsg(null)
    const r = await applyPresetTo(repo.path, repo.name, t.id, t.label)
    if (r.ok && !t.presetPath) await window.obsLoader.repos.setInstall(repo.path, t.id)
    setBusy(false)
    if (r.ok) notify({ tone: r.tone, text: r.text + (!t.presetPath ? ` ${t.label} now follows it.` : '') }); else setMsg({ tone: r.tone, text: r.text })
    await refresh()
  }
  const openManager = (section?: string) => { setOpen(true); if (section) setTimeout(() => jump(section), 60) }

  const counts = ov ? [
    plural(ov.layouts.length, 'scene collection'), plural(ov.outputs.length, 'profile'),
    ...(ov.files.length ? [`${plural(ov.files.length, 'file')} (${size(ov.files.reduce((n, f) => n + f.size, 0))})`] : []),
    ...(ov.keys.count ? [plural(ov.keys.count, 'stream key')] : []),
  ] : []

  return (
    <section data-theme={repo.theme || undefined} className="card p-3 space-y-2 min-w-0 h-full flex flex-col" aria-label={`Preset ${repo.name}`}>
      {/* header: picture and name, then export and details */}
      <div className="flex items-center gap-2">
        {repo.icon ? <img src={repo.icon} alt="" width={28} height={28} className="rounded-theme shrink-0" /> : <Icon name="layers" size={18} className="text-muted shrink-0" />}
        {renaming ? (
          <form className="flex-1 min-w-0 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void renameHere() }}>
            <input className="input flex-1 min-w-0 px-2 py-1" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New name for this preset" onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)} />
            <button className="btn btn-accent px-3 py-1" type="submit" disabled={busy || !newName.trim()}>Rename</button>
          </form>
        ) : (
          <div className="group/name flex items-center gap-1.5 flex-1 min-w-0" onDoubleClick={() => { setNewName(repo.name); setRenaming(true) }} title="Double-click to rename">
            <h2 className="bt-panel-title font-semibold min-w-0 truncate" title={repo.name}>{repo.name}</h2>
            <button className="btn btn-ghost px-1.5 py-0.5 text-xs text-muted shrink-0 hidden group-hover/name:inline-block focus:inline-block" aria-label={`Rename ${repo.name}`} onClick={() => { setNewName(repo.name); setRenaming(true) }}>Rename</button>
          </div>
        )}
        <IconButton icon="fileUp" kind="file" label="Export this preset to a file" active={exporting} onClick={() => setExporting(!exporting)} />
        <IconButton icon="settings" label="Show details" onClick={() => setOpen(true)} />
      </div>
      <p className="text-xs text-muted">{counts.join(' · ')}</p>
      <div className="flex gap-1.5 flex-wrap items-center text-xs">
        {users.length > 0
          ? <><span className="text-muted">Used by</span>{users.map((u) => <Chip key={u.id} icon="monitor">{u.label}</Chip>)}</>
          : <span className="text-muted">No OBS follows it yet.</span>}
        {(repo.issues ?? 0) > 0 && <button className="chip text-xs px-2 py-0.5 rounded-full bg-warn/20 font-semibold" onClick={() => setSorting(true)} aria-label={`${repo.issues} clash${repo.issues === 1 ? '' : 'es'} to sort out`}>({repo.issues}) Sort out</button>}
      </div>

      {users.length === 0 && (
        <button className="btn px-3 py-1.5 w-full" disabled={busy || usable.length === 0} onClick={() => void applyNow()}>{busy ? 'Applying…' : 'Apply to OBS'}</button>
      )}

      {msg && <Message tone={msg.tone}>{msg.text}</Message>}

      {/* GitHub: one line and one button */}
      <div className="kind-panel kind-cloud p-2 flex items-center gap-2 mt-auto" role="group" aria-label="GitHub">
        <Icon name="cloud" size={15} className="kind-text shrink-0" />
        <span className="text-sm flex-1 min-w-0">{ghLine}{online && repo.online && <> <button className="underline text-xs kind-text" disabled={!repo.online.url} onClick={() => repo.online?.url && window.obsLoader.app.openExternal(repo.online.url)}>{repo.online.name}</button></>}</span>
        {online
          ? <button className="btn btn-accent px-3 py-1" disabled={busy || !checked} onClick={() => void sync()}>{busy ? 'Syncing…' : 'Sync with GitHub'}</button>
          : <button className="btn px-3 py-1" disabled={busy} onClick={() => openManager('m-online')}>Back up online…</button>}
      </div>

      {clash && (
        <Message tone="bad">
          <strong>This computer and GitHub changed the very same thing differently: {clash.clashes?.length ? clash.clashes.slice(0, 6).join('; ') : clash.files.map(friendlyFile).join('; ')}.</strong> Everything else was combined. Choose whose version to keep for just that part.
          {clash.cmp?.mine && clash.cmp?.theirs && (
            <ul className="mt-1 space-y-0.5 text-sm">
              <li><strong>This computer:</strong> last update {new Date(clash.cmp.mine.date).toLocaleString()}, “{clash.cmp.mine.subject}”.</li>
              <li><strong>GitHub:</strong> last update {new Date(clash.cmp.theirs.date).toLocaleString()} by {clash.cmp.theirs.author}, “{clash.cmp.theirs.subject}”.</li>
            </ul>
          )}
          <div className="mt-2 flex gap-2 flex-wrap">
            <button className="btn btn-accent px-3 py-1" disabled={busy} onClick={() => void sync('mine')}>Keep this computer’s</button>
            <button className="btn px-3 py-1" disabled={busy} onClick={() => void sync('theirs')}>Use GitHub’s</button>
            <button className="btn btn-ghost px-3 py-1" onClick={() => setClash(null)}>Cancel</button>
          </div>
          <p className="text-xs text-muted mt-1">Nothing is lost: the one you do not pick stays in History.</p>
        </Message>
      )}

      {renamed.map((r) => (
        <Message key={r.id} tone="warn">
          <strong>“{baseName(r.from)}” looks like it was renamed to “{baseName(r.to)}”.</strong> It is the same file, so nothing is lost.
          <div className="mt-2 flex gap-2 items-center flex-wrap">
            <button className="btn btn-accent px-3 py-1" disabled={busy} onClick={() => void useNewName(r)}>Use the new name</button>
            <span className="text-xs text-muted">{linkedId ? `The preset and ${obsName} will both follow it.` : 'The preset will follow it.'}</span>
          </div>
        </Message>
      ))}

      {needs.filter((n) => !renamed.some((r) => r.id === n.id)).length > 0 && (
        <div className="space-y-1">
          <h3 className="font-semibold text-sm flex items-center gap-2"><Icon name="image" size={14} /> Big files this computer still needs</h3>
          {needs.filter((n) => !renamed.some((r) => r.id === n.id)).map((n) => (
            <div key={n.id} className="bt-row flex items-center gap-3 py-1">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{n.filename} {n.reason === 'changed' && <Chip tone="warn">newer version in the preset</Chip>}</div>
                <div className="text-xs text-muted">{ov?.files.find((f) => f.id === n.id)?.stored ? 'It is in your big-file storage: open the details and press “Download from storage”.' : (n.path ?? n.hint ?? 'Not chosen yet')}</div>
              </div>
              <button className="btn px-3 py-1" onClick={async () => {
                const f = await window.obsLoader.files.pick(`Find ${n.filename}`)
                if (f) { await window.obsLoader.repos.setAsset(repo.path, n.id, f); setNeeds(await window.obsLoader.repos.needs(repo.path)); await loadOverview() }
              }}>{n.reason === 'changed' ? 'Choose again…' : 'Locate…'}</button>
            </div>
          ))}
        </div>
      )}

      {exporting && createPortal(<ExportPanel repo={repo} onDone={(m) => { setMsg(m) }} onClose={() => setExporting(false)} />, document.body)}

      {open && createPortal(
        <div className="modal-backdrop z-40 flex items-stretch justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
        <div className="card w-full max-w-5xl flex flex-col min-h-0 overflow-hidden" role="dialog" aria-modal="true" aria-label={`Manage ${repo.name}`}>
          <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
            <Icon name="layers" size={18} className="text-muted" />
            <h2 className="font-semibold flex-1 truncate">Manage “{repo.name}”</h2>
            <button className="btn btn-ghost px-2 py-1" aria-label="Hide details" onClick={() => setOpen(false)}><Icon name="x" size={14} /> Close</button>
          </div>
          <div className="flex min-h-0 flex-1">
            <nav className="w-44 shrink-0 border-r border-line p-3 space-y-1 text-sm overflow-y-auto" aria-label="Sections">
              {[['m-parts', 'Where parts are kept'], ['m-online', 'Online backup'], ['m-apply', 'Applying'], ['m-setup', 'Setup steps'], ['m-look', 'Picture & colours'], ['m-names', 'Names & parts'], ['m-more', 'History & more']].map(([id, label]) => (
                <button key={id} className="bt-nav w-full text-left px-2 py-1.5" onClick={() => jump(id)}>{label}</button>
              ))}
            </nav>
            <div ref={pane} className="relative flex-1 overflow-y-auto p-4 space-y-6">
          <section id="m-parts">{ov && <StoragePanel repo={repo} ov={ov} changed={async () => { await loadOverview(); await refresh() }} />}</section>

          <section id="m-online" className="space-y-3">{online ? <div className="space-y-2">
            <h3 className="font-semibold text-sm flex items-center gap-2"><Icon name="cloud" size={14} /> Online backup</h3>
            <Choice checked disabled={busy} onChange={(on) => !on && toggleOnline(false)} title="Back up online (GitHub)" help="Every save is uploaded automatically, so a copy is always on GitHub." />
            {ov && ov.onlyHere.length > 0 && <p className="text-sm text-muted">Not on GitHub: {ov.onlyHere.join(', ')}.</p>}
            {ov && ov.onlyHere.length === 0 && ov.keys.count === 0 && <p className="text-sm text-muted">Everything in this preset is uploaded.</p>}
          </div> : (
            <div className="space-y-2">
              <h3 className="font-semibold text-sm flex items-center gap-2"><Icon name="cloud" size={14} /> Online backup</h3>
              <p className="text-sm text-muted">Not backed up online. It only exists on this computer. A GitHub copy is updated whenever you save, so you can use this preset on your other computers. Only the parts ticked in “Where parts are kept” go up.</p>
              {!gh.connected && <p className="text-sm text-muted">To switch this on, sign in to GitHub in <button className="underline" onClick={() => { setOpen(false); go('settings') }}>Settings</button> first.</p>}
              {gh.connected && (
                <>
                  <Field label="Name on GitHub" hint="Always starts with OBS-Config- so they are easy to find.">
                    <div className="flex items-center gap-1">
                      <span className="mono text-muted">OBS-Config-</span>
                      <input className="input flex-1 px-2 py-1.5" aria-label="Name on GitHub" value={ghName} onChange={(e) => setGhName(e.target.value)} />
                    </div>
                  </Field>
                  <OwnerPick value={org} onChange={setOrg} login={gh.login} />
                  <Choice checked={priv} onChange={setPriv} title="Keep it private" help={org ? `Only people in ${org} that you let in can see it. Choose before switching backup on.` : 'Only you can see it on GitHub. Choose before switching backup on.'} />
                  <Choice checked={false} disabled={busy} onChange={(on) => on && toggleOnline(true)} title="Back up online (GitHub)" />
                </>
              )}
              {replaceAsk && (
                <Message tone="warn">
                  <strong>“OBS-Config-{ghName.trim() || repo.name}” already exists{org ? ` in ${org}` : ' on your GitHub'}.</strong> Use that one, and replace everything in it with this preset? Whatever is in it now stops being the current version (its older saves stay in GitHub's history).
                  <div className="mt-2 flex gap-2 flex-wrap">
                    <button className="btn btn-accent px-3 py-1" disabled={busy} onClick={() => toggleOnline(true, true)}>Yes, replace what is in it</button>
                    <button className="btn btn-ghost px-3 py-1" onClick={() => setReplaceAsk(false)}>No, pick another name</button>
                  </div>
                </Message>
              )}
            </div>
          )}
          {online && gh.connected && repo.online && <RenameOnline repo={repo} refresh={refresh} notify={notify} />}
          {online && (
            <div className="space-y-1">
              <h3 className="font-semibold text-sm">Reset to the GitHub copy</h3>
              {!resetAsk ? <button className="btn px-3 py-1.5" disabled={busy} onClick={() => setResetAsk(true)}>Reset this preset to the GitHub copy…</button> : (
                <div className="space-y-1 text-sm">
                  <p>Make this preset exactly what is on GitHub? Anything saved only on this computer since the last upload is set aside (it stays in History and can be brought back). Things that are not on GitHub (stream keys, files kept only here, parts you chose not to upload) are not touched, and OBS itself is not changed until you take the updates on the Installations tab.</p>
                  <div className="flex gap-2">
                    <button className="btn btn-accent px-3 py-1" disabled={busy} onClick={() => void resetToCloud()}>Yes, reset</button>
                    <button className="btn px-3 py-1" onClick={() => setResetAsk(false)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="space-y-1">
            <h3 className="font-semibold text-sm">Online address</h3>
            {repo.remoteUrl && !editRemote ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="mono">{repo.remoteUrl}</span>
                <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={() => { setRemoteUrl(repo.remoteUrl ?? ''); setEditRemote(true) }}>Change</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input className="input flex-1 px-2 py-1.5" placeholder="Use another online address: https://github.com/you/my-setup.git" value={remoteUrl} onChange={(e) => setRemoteUrl(e.target.value)} aria-label="Online address" />
                <button className="btn px-3" disabled={busy || !remoteUrl.trim()} onClick={saveRemote}>Save address</button>
                {editRemote && <button className="btn btn-ghost px-3" onClick={() => setEditRemote(false)}>Cancel</button>}
              </div>
            )}
          </div></section>

          <section id="m-apply" className="space-y-2">
            <h3 className="font-semibold text-sm">Put this preset into an OBS</h3>
            <p className="text-xs text-muted">An OBS that follows this preset takes its updates on the Installations tab. Here you can put the whole preset into any OBS right away, or go through it step by step first.</p>
            <div className="flex gap-2 flex-wrap items-center">
              <select className="input px-2 py-1.5" aria-label="Which OBS" value={applyTo || primary?.id || usable[0]?.id || ''} onChange={(e) => setApplyTo(e.target.value)}>
                {usable.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
              </select>
              <button className="btn px-3 py-1.5" disabled={busy || usable.length === 0} onClick={() => apply(repo.path, applyTo || primary?.id || usable[0]?.id)}>Review before applying…</button>
              <button className="btn px-3 py-1.5" disabled={busy || usable.length === 0} onClick={async () => {
                const id = applyTo || primary?.id || usable[0]?.id; const target = usable.find((i) => i.id === id); if (!target) return
                setBusy(true); const r = await applyPresetTo(repo.path, repo.name, target.id, target.label); setBusy(false)
                setOpen(false); notify({ tone: r.tone, text: r.text }); await refresh()
              }}>Replace that OBS with this preset</button>
            </div>
            <p className="text-xs text-muted">“Replace” makes that OBS match the preset: what the OBS has that the preset lacks is lost, replaced files are backed up first.</p>
          </section>

          <section id="m-setup"><SetupSteps presetPath={repo.path} authoring /></section>
          <section id="m-look" className="space-y-2">
            <h3 className="font-semibold text-sm">Picture and colours</h3>
            <p className="text-xs text-muted">The picture is cut to a square and made one small size (128 × 128). It is kept inside the preset, so it goes to GitHub with it. The colours are only for how this preset looks on this computer.</p>
            <div className="flex gap-2 items-center flex-wrap">
              {repo.icon && <img src={repo.icon} alt="Preset picture" width={48} height={48} className="rounded-theme" />}
              <button className="btn px-3 py-1.5" disabled={busy} onClick={async () => { const r = await window.obsLoader.presets.setIcon(repo.path); if (!r.ok) setMsg({ tone: 'bad', text: r.error }); else if (!r.cancelled) await refresh() }}>{repo.icon ? 'Change picture…' : 'Choose a picture…'}</button>
              {repo.icon && <button className="btn btn-ghost px-3 py-1.5" disabled={busy} onClick={async () => { await window.obsLoader.presets.removeIcon(repo.path); await refresh() }}>Remove picture</button>}
              <label className="text-sm ml-auto">Colours
                <select className="input ml-2 px-2 py-1" aria-label="Colours for this preset" value={repo.theme ?? ''} onChange={async (e) => { await window.obsLoader.presets.setTheme(repo.path, e.target.value || null); await refresh() }}>
                  <option value="">Same as the app</option>
                  {PALETTES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
            </div>
          </section>
          <section id="m-names"><Details repo={repo} installId={linkedId} refresh={refresh} obsNote notify={notify} /></section>
          <section id="m-more" className="space-y-2"><div className="flex gap-2 flex-wrap">
            <button className="btn btn-ghost px-3 py-1.5 inline-flex items-center gap-1.5" onClick={async () => setLog(log ? null : await window.obsLoader.repos.log(repo.path))}><Icon name="clock" size={14} /> {log ? 'Hide history' : 'History'}</button>
            <button className="btn btn-ghost px-3 py-1.5 inline-flex items-center gap-1.5" onClick={() => window.obsLoader.repos.openFolder(repo.path)}><Icon name="folder" size={14} /> Open folder</button>
            <button className="btn btn-ghost px-3 py-1.5 inline-flex items-center gap-1.5" onClick={async () => { await window.obsLoader.repos.remove(repo.path); await refresh() }}><Icon name="trash" size={14} /> Remove from list</button>
          </div>
          {log && (
            <ul className="text-sm space-y-0.5">
              {log.map((l) => <li key={l.hash} className="bt-row py-0.5"><span className="mono text-muted">{l.hash}</span> {l.subject} <span className="text-muted">· {new Date(l.date).toLocaleString()}</span></li>)}
            </ul>
          )}
          </section>
            </div>
          </div>
        </div>
        </div>,
        document.body
      )}
      {sorting && <ConflictPanel presetPath={repo.path} presetName={repo.name} obsName={obsName} onClose={() => setSorting(false)} onDone={() => { void refresh(); window.dispatchEvent(new Event('obscl:issues')) }} />}
    </section>
  )
}
