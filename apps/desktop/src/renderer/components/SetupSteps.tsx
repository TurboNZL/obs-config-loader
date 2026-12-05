import { useEffect, useRef, useState } from 'react'
import type { SetupStepInfo } from '../../../electron/api'
import { Card, Chip, Choice, Field, Message } from '../ui'
import { useScriptTabs } from './ScriptTabs'

type Run = { id: string; lines: string[]; done: boolean; exitCode?: number | null; message?: string }

/**
 * What a preset can do for you beyond OBS settings: set up the program it needs, run its own installer. Nobody opens a terminal: each
 * step is a button, shown in words first. Nothing runs by itself, because a preset can come from anyone.
 */
export function SetupSteps({ presetPath, authoring, onChanged, title, card, installId }: { /** The OBS the steps are used with (its folders go into `{{obs}}`). */ installId?: string; presetPath: string; authoring?: boolean; onChanged?: () => void; title?: string; /** Show it as a card of its own, and show nothing at all when there are no steps (no empty card). */ card?: boolean }) {
  const [steps, setSteps] = useState<SetupStepInfo[] | null>(null)
  const [folders, setFolders] = useState<string[]>([])
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const tabs = useScriptTabs()
  const [presetName, setPresetName] = useState('')

  const load = async () => { const r = await window.obsLoader.setup.plan(presetPath, installId); setSteps(r.steps); setFolders(r.folders); setPresetName(r.name ?? '') }
  useEffect(() => { void load(); return () => window.clearTimeout(timer.current) }, [presetPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (s: SetupStepInfo) => {
    setError(null)
    if (s.mode === 'tab') { const err = await tabs.open(presetPath, s.id, s.tab ?? s.title, presetName || s.title, installId); if (err) setError(err); else onChanged?.(); return }
    const r = await window.obsLoader.setup.run(presetPath, s.id, installId)
    if (!r.ok) { setError(r.error); return }
    const state: Run = { id: s.id, lines: [], done: false }
    setRun(state)
    const tick = async () => {
      const p = await window.obsLoader.setup.poll(r.runId, state.lines.length)
      state.lines = [...state.lines, ...p.lines]; state.done = p.done; state.exitCode = p.exitCode; state.message = p.message
      setRun({ ...state })
      if (p.done) { await load(); onChanged?.() } else timer.current = window.setTimeout(() => void tick(), 700)
    }
    void tick()
  }

  if (!steps) return null
  if (!steps.length && !authoring) return null
  const busy = !!run && !run.done

  const Wrap = ({ children }: { children: React.ReactNode }) => (card ? <Card title={title ?? (authoring ? 'Control tabs' : 'Setup steps')}>{children}</Card> : <div className="space-y-2"><h3 className="font-semibold text-sm">{title ?? (authoring ? 'Control tabs' : 'Setup steps')}</h3>{children}</div>)
  return (
    <Wrap>
      {steps.length > 0 && <p className="text-xs text-muted">{authoring ? 'These run on whoever uses this preset, when they press the button. Nothing runs by itself, and nobody needs a terminal.' : 'This setup can finish the job for you. Nothing runs until you press a button, and you never need a terminal.'}</p>}
      {steps.map((s) => (
        <div key={s.id} className="bt-row py-2 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium flex-1 min-w-40">{s.title}</span>
            {s.optional && <Chip>optional</Chip>}
            {s.ranBefore && <Chip tone="good">done earlier</Chip>}
            {s.changedSince && <Chip tone="warn">changed since you last ran it</Chip>}
            {s.command
              ? <button className={'btn px-3 py-1 ' + (s.ranBefore ? '' : 'btn-accent')} disabled={busy} onClick={() => void start(s)}>{run?.id === s.id && busy ? 'Running…' : s.mode === 'open' || s.mode === 'tab' ? 'Open it' : s.ranBefore ? 'Run again' : 'Run'}</button>
              : null}
            {authoring && installId && s.mode === 'tab' && <label className="text-xs inline-flex items-center gap-1"><input type="checkbox" checked={s.pin} onChange={async (e) => { await window.obsLoader.setup.setPin(presetPath, s.id, e.target.checked); await load(); onChanged?.() }} /> Button on the cards</label>}
            {authoring && <button className="btn btn-ghost px-2 py-0.5 text-xs" onClick={async () => { await window.obsLoader.setup.remove(presetPath, s.id); await load(); onChanged?.() }}>Remove</button>}
          </div>
          {s.why && <p className="text-xs text-muted">{s.why}</p>}
          {s.problem && <p className="text-xs text-muted">{s.problem}</p>}
          {s.changedSince && <p className="text-xs">Something in this step is different from last time. Look at what it will run before you press the button.</p>}
          {s.command && (
            <details>
              <summary className="text-xs cursor-pointer text-muted">What exactly will run</summary>
              <p className="mono text-xs mt-1 break-all">{[s.command.program, ...s.command.args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}</p>
              <p className="text-xs text-muted">in the folder {s.command.cwd}</p>
            </details>
          )}
          {run?.id === s.id && (
            <div className="space-y-1">
              {!run.done && <p className="text-xs">Working… this can take a few minutes. Keep this window open.</p>}
              {run.done && run.exitCode === 0 && <Message tone="good">{s.mode === 'open' ? 'Opened.' : 'Finished.'}</Message>}
              {run.done && run.exitCode !== 0 && <Message tone="bad">{run.message ?? 'It did not finish.'} Open the details below, fix what it says, and press Run again. Nothing was lost.</Message>}
              {run.lines.length > 0 && (
                <details open={run.done && run.exitCode !== 0}>
                  <summary className="text-xs cursor-pointer text-muted">Show what it said ({run.lines.length} lines)</summary>
                  <pre className="cmd mono rounded-theme max-h-56 overflow-auto text-xs">{run.lines.slice(-200).join('\n')}</pre>
                </details>
              )}
            </div>
          )}
        </div>
      ))}
      {error && <Message tone="bad">{error}</Message>}
      {authoring && (adding
        ? <AddStep canPin={!!installId} presetPath={presetPath} folders={folders} onDone={async (added) => { setAdding(false); if (added) { await load(); onChanged?.() } }} />
        : <button className="btn btn-ghost px-3 py-1 text-sm" onClick={() => setAdding(true)}>Add a control tab…</button>)}
    </Wrap>
  )
}

function AddStep({ presetPath, folders, onDone, canPin }: { canPin?: boolean; presetPath: string; folders: string[]; onDone: (added: boolean) => void }) {
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [windows, setWindows] = useState('')
  const [unix, setUnix] = useState('')
  const [args, setArgs] = useState('')
  const [tab, setTab] = useState('')
  const [open, setOpen] = useState(false)
  const [optional, setOptional] = useState(false)
  const [pin, setPin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** First the file (chosen or suggested), then the few questions; by hand is the last resort. */
  const [stage, setStage] = useState<'pick' | 'form'>('pick')
  const [picked, setPicked] = useState<string | null>(null)
  const [tips, setTips] = useState<{ label: string; file: string; variable?: string; rel: string }[]>([])
  useEffect(() => { void window.obsLoader.setup.suggest(presetPath).then(setTips).catch(() => setTips([])) }, [presetPath])
  /** Fill in what runs from a file: Python files run with the computer's Python, other files run as they are. */
  const useFile = (where: string, file: string) => {
    const name = file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
    if (!title) setTitle(name.charAt(0).toUpperCase() + name.slice(1))
    if (/\.pyw?$/i.test(file)) { setWindows('{{python}}'); setUnix('{{python}}'); setArgs(where) }
    else if (/\.(bat|cmd)$/i.test(file)) { setWindows(where); setUnix('') ; setArgs('') }
    else { setUnix(where); setWindows(''); setArgs('') }
    setPicked(file); setStage('form')
  }
  const save = async () => {
    const r = await window.obsLoader.setup.add(presetPath, { title, why, windows, unix, open, optional, pin: pin && !!tab.trim(), tab: tab.trim() || undefined, args: args.split('\n').map((a) => a.trim()).filter(Boolean) })
    if (!r.ok) setError(r.error); else onDone(true)
  }
  if (stage === 'pick') return (
    <div className="kind-panel kind-file p-3 space-y-3">
      <div>
        <h4 className="text-sm font-medium">Which file should the control tab run?</h4>
        <p className="text-xs text-muted">Pick a program or script. It is kept inside this preset, so it goes wherever the preset goes. It only runs when someone presses its button.</p>
      </div>
      <button className="btn btn-accent px-3 py-1.5" onClick={async () => { setError(null); const r = await window.obsLoader.setup.importFile(presetPath); if (!r.ok) { if (r.error) setError(r.error); return } useFile(`{{bundle}}/${r.rel}`, r.file) }}>Choose a file from this computer…</button>
      {tips.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted">Or use one that is already in this preset:</p>
          {tips.map((t) => (
            <button key={t.variable + t.rel} className="btn btn-ghost w-full justify-start px-2 py-1 text-left text-sm" onClick={() => useFile(t.variable ? `{{var:${t.variable}}}/${t.rel}` : `{{bundle}}/${t.rel}`, t.file)}>
              <span className="truncate">{t.label}</span>{t.variable && <span className="text-xs text-muted ml-2">in the folder {t.variable}</span>}
            </button>
          ))}
        </div>
      )}
      {error && <Message tone="bad">{error}</Message>}
      <div className="flex gap-3 items-center">
        <button className="btn btn-ghost px-3 py-1" onClick={() => onDone(false)}>Cancel</button>
        <button className="underline text-xs text-muted" onClick={() => setStage('form')}>Set it up by hand instead</button>
      </div>
    </div>
  )
  return (
    <div className="kind-panel kind-file p-3 space-y-2">
      {picked && <p className="text-sm">Running <b>{picked}</b>. Give the tab a name and say what it does.</p>}
      <p className={'text-xs text-muted ' + (picked ? 'hidden' : '')}>A control tab runs a file that is part of this preset (for example the installer inside its script folder). Write where the file is with a folder name in double curly brackets, like <span className="mono">{'{{var:SCRIPT_FOLDER}}/install.bat'}</span>. Use <span className="mono">{'{{python}}'}</span> to run a Python file with whatever Python the person has, and <span className="mono">{'{{bundle}}'}</span> for this preset's own folder.</p>
      <Field label="Name of the step"><input className="input w-full px-2 py-1.5" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Set up the voice switcher" /></Field>
      <Field label="What it does, in one sentence"><input className="input w-full px-2 py-1.5" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Downloads what it needs and asks a few questions." /></Field>
      <Field label="Show its screens in a tab of this app (name of the tab, optional)"><input className="input w-full px-2 py-1.5" value={tab} onChange={(e) => setTab(e.target.value)} placeholder="Manager" maxLength={24} /></Field>
      <details open={!picked} className="space-y-2"><summary className="cursor-pointer text-xs text-muted">{picked ? 'What exactly it runs' : 'What it runs'}</summary>
      <Field label="What to run on Windows"><input className="input w-full px-2 py-1.5 mono" value={windows} onChange={(e) => setWindows(e.target.value)} placeholder="{{var:SCRIPT_FOLDER}}/install.bat" /></Field>
      <Field label="What to run on Linux and Mac"><input className="input w-full px-2 py-1.5 mono" value={unix} onChange={(e) => setUnix(e.target.value)} placeholder="{{var:SCRIPT_FOLDER}}/install.sh" /></Field>
      <Field label="Extra words to give it (optional, one per line)"><textarea className="input w-full px-2 py-1.5 mono" rows={2} value={args} onChange={(e) => setArgs(e.target.value)} /></Field>
      {folders.length > 0 && <p className="text-xs text-muted">Folders this preset knows: <span className="mono">{folders.join(', ')}</span></p>}
      </details>
      <Choice checked={open} onChange={setOpen} title="It opens its own window" help="Start it and leave it running, instead of waiting for it to finish." />
      <Choice checked={optional} onChange={setOptional} title="Optional" />
      {canPin && <Choice checked={pin && !!tab.trim()} onChange={setPin} title="Show a button for it on this installation's card" help="The button shows on every installation that uses this preset. Needs a tab name above." />}
      {error && <Message tone="bad">{error}</Message>}
      <div className="flex gap-2">
        <button className="btn btn-accent px-3 py-1" onClick={() => void save()}>Add it</button>
        <button className="btn btn-ghost px-3 py-1" onClick={() => onDone(false)}>Cancel</button>
      </div>
    </div>
  )
}

/** A button for each control tab the preset pinned to the cards, so it opens in one click from a card. */
export function ControlTabButtons({ presetPath, installId }: { presetPath: string; installId?: string }) {
  const [steps, setSteps] = useState<{ step: SetupStepInfo; name: string }[]>([])
  const [error, setError] = useState<string | null>(null)
  const tabs = useScriptTabs()
  useEffect(() => {
    let live = true
    void window.obsLoader.setup.plan(presetPath, installId).then((r) => { if (live) setSteps(r.steps.filter((s) => s.mode === 'tab' && s.pin && s.command).map((step) => ({ step, name: r.name ?? '' }))) }).catch(() => { if (live) setSteps([]) })
    return () => { live = false }
  }, [presetPath, installId])
  if (!steps.length) return null
  return (
    <div className="flex gap-2 flex-wrap">
      {steps.map(({ step, name }) => (
        <button key={step.id} className="btn px-3 py-1.5 flex-1" onClick={async () => { setError(null); const err = await tabs.open(presetPath, step.id, step.tab ?? step.title, name || step.title, installId); if (err) setError(err) }}>Open {step.tab ?? step.title}</button>
      ))}
      {error && <p className="text-xs text-bad w-full">{error}</p>}
    </div>
  )
}
