import type { ChangeDetail } from '../../../electron/api'
import { Chip } from '../ui'
import { Icon } from './Icon'

/** A file name inside a preset, in words a person would use. */
export function friendlyFile(file: string): string {
  let m: RegExpMatchArray | null
  if (file === 'manifest.json') return 'Preset information (plugins, versions, names)'
  if (file === 'assets.lock.json') return 'List of files the scenes use'
  if ((m = file.match(/^collections\/(.+)\.platforms\.json$/))) return `Scene collection “${m[1]}”: capture sources for each system`
  if ((m = file.match(/^collections\/(.+)\.json$/))) return `Scene collection “${m[1]}”`
  if ((m = file.match(/^profiles\/([^/]+)\/service\.json$/))) return `Profile “${m[1]}”: streaming service`
  if ((m = file.match(/^profiles\/([^/]+)\/basic\.ini$/))) return `Profile “${m[1]}”: main settings`
  if ((m = file.match(/^profiles\/([^/]+)\/(.+)$/))) return `Profile “${m[1]}”: ${m[2]}`
  if (file === 'global/obs-websocket.json') return 'Remote-control settings (WebSocket)'
  if ((m = file.match(/^scripts\/projects\/[^/]+\/(.+)$/))) return `Script folder file: ${m[1]}`
  if ((m = file.match(/^scripts\/[^/]+\/(.+)$/))) return `Script: ${m[1]}`
  if (file === 'local/keys.json') return 'Secret codes (kept only inside the preset, on this computer)'
  if ((m = file.match(/^local\/media\/[^/]+\/(.+)$/))) return `Copy of the file ${m[1]}`
  if ((m = file.match(/^media\/[^/]+\/(.+)$/))) return `File: ${m[1]}`
  return file
}

const MARK = {
  added: { icon: 'plus', colour: '--good', word: 'new' },
  removed: { icon: 'trash', colour: '--bad', word: 'removed' },
  deleted: { icon: 'trash', colour: '--bad', word: 'removed' },
  changed: { icon: 'pencil', colour: '--warn', word: 'changed' },
  modified: { icon: 'pencil', colour: '--warn', word: 'changed' },
} as const

function Mark({ status }: { status: keyof typeof MARK }) {
  const m = MARK[status]
  return <Icon name={m.icon} size={14} className="shrink-0" style={{ color: `hsl(var(${m.colour}))` }} aria-label={m.word} />
}

/** The picture for a part: a scene collection, a profile, a script, a file. */
function partIcon(file: string) {
  return /^collections\//.test(file) ? 'grid' : /^profiles\//.test(file) ? 'settings' : /^scripts\//.test(file) ? 'code' : /^global\//.test(file) ? 'plug' : 'file'
}

/** What is different, in OBS's own words, as one short line each: a picture for new / changed / removed, then the scene, source or setting. */
export function ChangeList({ details, files }: { details?: ChangeDetail[]; files: string[]; obsName?: string }) {
  const rows: ChangeDetail[] = details?.length ? details : files.map((f) => ({ file: f, status: 'modified' as const, added: 0, removed: 0 }))
  return (
    <ul className="space-y-1.5" aria-label="What changed">
      {rows.map((d) => (
        <li key={d.file} className="rounded-theme border border-line bg-raised/40 px-2.5 py-1.5">
          <div className="text-sm font-medium flex items-center gap-2">
            <Icon name={partIcon(d.file)} size={14} className="text-muted shrink-0" />
            <span className="flex-1 min-w-0 truncate" title={friendlyFile(d.file)}>{friendlyFile(d.file)}</span>
            {!d.items?.length && <><Mark status={d.status === 'added' ? 'added' : d.status === 'deleted' ? 'deleted' : 'changed'} /><span className="text-xs text-muted">{d.status === 'added' ? 'new' : d.status === 'deleted' ? 'removed' : 'changed'}</span></>}
            {d.local && <Chip icon="drive">this computer only</Chip>}
          </div>
          {d.items && d.items.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-sm pl-6">
              {d.items.map((i) => <li key={i.key} className="flex items-center gap-2"><Mark status={i.status} /><span className="min-w-0 truncate">{i.label}</span>{i.what && <span className="text-xs text-muted truncate">{i.what}</span>}</li>)}
            </ul>
          )}
          {!d.items?.length && d.summary && <p className="mt-0.5 text-xs text-muted pl-6">{d.summary}</p>}
        </li>
      ))}
    </ul>
  )
}
