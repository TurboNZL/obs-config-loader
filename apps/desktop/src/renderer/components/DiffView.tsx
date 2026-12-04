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
  if (file === 'local/keys.json') return 'Stream keys (kept only inside the preset, on this computer)'
  if ((m = file.match(/^local\/media\/[^/]+\/(.+)$/))) return `Copy of the file ${m[1]}`
  if ((m = file.match(/^media\/[^/]+\/(.+)$/))) return `File: ${m[1]}`
  return file
}

const WORD = { added: 'new', removed: 'removed', changed: 'changed' } as const

/** What is different, in OBS's own words: scene collections and profiles with their scenes, sources and settings. Never lines of a file. */
export function ChangeList({ details, files, obsName }: { details?: ChangeDetail[]; files: string[]; obsName?: string }) {
  const rows: ChangeDetail[] = details?.length ? details : files.map((f) => ({ file: f, status: 'modified' as const, added: 0, removed: 0 }))
  return (
    <ul className="space-y-2" aria-label="What changed">
      {rows.map((d) => (
        <li key={d.file} className="rounded-theme border border-line bg-raised/40 px-3 py-2">
          <div className="text-sm font-medium flex items-center gap-2">
            <Icon name={d.status === 'added' ? 'plus' : d.status === 'deleted' ? 'trash' : 'pencil'} size={14} style={{ color: `hsl(var(${d.status === 'added' ? '--good' : d.status === 'deleted' ? '--bad' : '--warn'}))` }} />
            <span className="flex-1 min-w-0">{friendlyFile(d.file)}</span>
            {d.status === 'added' && <span className="text-xs text-muted">{obsName ? `new in ${obsName}` : 'new'}</span>}
            {d.status === 'deleted' && <span className="text-xs text-muted">only in the preset</span>}
            {d.local && <Chip icon="drive">only on this computer</Chip>}
          </div>
          {d.items && d.items.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-sm">
              {d.items.map((i) => <li key={i.key}><span className="text-xs text-muted mr-1">{WORD[i.status]}</span>{i.label}{i.what && <span className="text-xs text-muted"> — {i.what}</span>}</li>)}
            </ul>
          )}
          {d.summary && <p className="mt-1 text-xs text-muted">Changed: {d.summary}</p>}
        </li>
      ))}
    </ul>
  )
}
