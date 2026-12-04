import { sameJson, SOFT_KEYS } from './jsonmerge.js'
import { parseIni } from './ini.js'

/** One scene, source or setting that differs, in OBS's own words. `what` says what is different about it. */
export interface ChangeItem { key: string; label: string; status: 'added' | 'removed' | 'changed'; what?: string }

/** What OBS and the system rewrite by themselves (a screen-capture permission token changes whenever it is granted again): never a change someone made. */
const VOLATILE = new Set(['RestoreToken', 'restore_token', 'restoreToken'])

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The value without the parts nobody edited. */
export function calm(v: any): any {
  if (Array.isArray(v)) return v.map(calm)
  if (isObj(v)) { const o: Record<string, any> = {}; for (const k of Object.keys(v)) if (!VOLATILE.has(k)) o[k] = calm(v[k]); return o }
  return v
}

const SAY: Record<string, string> = {
  muted: 'mute', volume: 'volume', balance: 'balance', enabled: 'switched on or off', filters: 'filters', mixers: 'audio tracks', hotkeys: 'hotkeys',
  monitoring_type: 'audio monitoring', sync: 'audio sync', flags: 'flags', deinterlace_mode: 'deinterlacing', private_settings: 'private settings', 'push-to-mute': 'push to mute', 'push-to-talk': 'push to talk',
}
const list = (xs: string[], max = 4) => (xs.length > max ? `${xs.slice(0, max).join(', ')} and ${xs.length - max} more` : xs.join(', '))

function sourceWhat(a: any, b: any): string {
  const out: string[] = []
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    if (k === 'settings' || VOLATILE.has(k) || k === 'versioned_id') continue
    if (!sameJson(calm(a?.[k]), calm(b?.[k]))) out.push(SAY[k] ?? k.replace(/_/g, ' '))
  }
  const sa = calm(a?.settings ?? {}), sb = calm(b?.settings ?? {})
  const keys = [...new Set([...Object.keys(sa), ...Object.keys(sb)])].filter((k) => !sameJson(sa[k], sb[k]))
  out.push(...keys.map((k) => k.replace(/_/g, ' ')))
  return out.length ? `changed: ${list(out)}` : ''
}

function sceneWhat(a: any, b: any): string {
  const items = (s: any): any[] => (Array.isArray(s?.settings?.items) ? s.settings.items : [])
  const id = (i: any) => String(i.id ?? i.name)
  const A = new Map(items(a).map((i) => [id(i), i])), B = new Map(items(b).map((i) => [id(i), i]))
  const added = [...A.values()].filter((i) => !B.has(id(i))).map((i) => `“${i.name}”`)
  const removed = [...B.values()].filter((i) => !A.has(id(i))).map((i) => `“${i.name}”`)
  const moved = [...A.entries()].filter(([k, i]) => B.has(k) && !sameJson(calm(i), calm(B.get(k)))).length
  const out: string[] = []
  if (added.length) out.push(`put in ${list(added, 3)}`)
  if (removed.length) out.push(`took out ${list(removed, 3)}`)
  if (moved) out.push(`${moved} ${moved === 1 ? 'item was' : 'items were'} moved, resized or shown/hidden`)
  const rest = sourceWhat({ ...a, settings: { ...(a?.settings ?? {}), items: undefined } }, { ...b, settings: { ...(b?.settings ?? {}), items: undefined } })
  if (rest) out.push(rest.replace(/^changed: /, ''))
  return out.join('; ')
}

const TOP: Record<string, string> = {
  scene_order: 'Order of the scenes', transitions: 'Transitions', quick_transitions: 'Quick transitions', groups: 'Groups', name: 'Name of the scene collection',
  saved_projectors: 'Saved projectors', preview_locked: 'Preview lock', scaling_enabled: 'Preview scaling', scaling_level: 'Preview scaling', scaling_off_x: 'Preview scaling', scaling_off_y: 'Preview scaling',
}
const label = (x: any) => `${x.id === 'scene' ? 'Scene' : 'Source'} “${x.name}”`

/** Scenes, sources and collection-wide settings that really differ between two versions of a scene collection. */
export function collectionChanges(before: any, after: any): ChangeItem[] {
  const key = (x: any) => String(x.uuid ?? x.name)
  const map = (j: any) => new Map<string, any>(((j?.sources ?? []) as any[]).map((x) => [key(x), x]))
  const B = map(before), A = map(after)
  const out: ChangeItem[] = []
  for (const [k, a] of A) {
    const b = B.get(k)
    if (!b) out.push({ key: k, label: label(a), status: 'added' })
    else if (!sameJson(calm(a), calm(b))) {
      const what = a.id === 'scene' ? sceneWhat(a, b) : sourceWhat(a, b)
      if (what || a.name !== b.name) out.push({ key: k, label: label(a), status: 'changed', ...(what ? { what } : a.name !== b.name ? { what: `renamed from “${b.name}”` } : {}) })
    }
  }
  for (const [k, b] of B) if (!A.has(k)) out.push({ key: k, label: label(b), status: 'removed' })
  const seen = new Set<string>()
  for (const k of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    if (k === 'sources' || SOFT_KEYS.has(k) || VOLATILE.has(k)) continue
    if (sameJson(calm(before?.[k]), calm(after?.[k]))) continue
    const l = TOP[k] ?? `Setting “${k.replace(/_/g, ' ')}”`
    if (seen.has(l)) continue
    seen.add(l)
    out.push({ key: `@${k}`, label: l, status: 'changed' })
  }
  // scenes first
  return out.sort((x, y) => Number(y.label.startsWith('Scene')) - Number(x.label.startsWith('Scene')) || x.label.localeCompare(y.label))
}
/** Kept under its old name for callers that still use it. */
export const sceneChanges = collectionChanges

const OS: Record<string, string> = { linux: 'Linux', win32: 'Windows', darwin: 'macOS' }
/** The per-system versions of capture sources (`collections/<id>.platforms.json`). */
export function platformChanges(before: any, after: any): ChangeItem[] {
  const out: ChangeItem[] = []
  for (const name of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    for (const os of new Set([...Object.keys(before?.[name] ?? {}), ...Object.keys(after?.[name] ?? {})])) {
      const a = before?.[name]?.[os], b = after?.[name]?.[os]
      if (sameJson(calm(a), calm(b))) continue
      out.push({ key: `p:${name}|${os}`, label: `Source “${name}” (the ${OS[os] ?? os} version)`, status: !a ? 'added' : !b ? 'removed' : 'changed', ...(a && b ? { what: sourceWhat(b, a) } : {}) })
    }
  }
  return out
}

/** The settings of a profile file that differ, as names ("Output › Mode"), never values (some are secret). */
export function settingChanges(file: string, before: string, after: string): string[] {
  const names = new Set<string>()
  if (/\.ini$/i.test(file)) {
    const m = (t: string) => new Map(parseIni(t).map((e) => [`${e.section} › ${e.key}`, e.value]))
    const A = m(after), B = m(before)
    for (const k of new Set([...A.keys(), ...B.keys()])) if (A.get(k) !== B.get(k)) names.add(k)
  } else if (/\.json$/i.test(file)) {
    const A = calm(JSON.parse(after)), B = calm(JSON.parse(before))
    if (isObj(A) && isObj(B)) { for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (!sameJson(A[k], B[k])) names.add(k.replace(/_/g, ' ')) } else if (!sameJson(A, B)) names.add('settings')
  }
  return [...names]
}

export interface FileChange { items?: ChangeItem[]; summary?: string; /** Differs only in what OBS or the system rewrite by themselves. */ noise: boolean }

/** What differs in one file, or that nothing a person did does. Files that cannot be read as JSON/ini count as real changes. */
export function describeFile(file: string, before: string | undefined, after: string | undefined): FileChange {
  try {
    if (/^collections\/[^/]+\.platforms\.json$/.test(file)) {
      const items = platformChanges(before ? JSON.parse(before) : {}, after ? JSON.parse(after) : {})
      return { items, noise: items.length === 0 }
    }
    if (/^collections\/[^/]+\.json$/.test(file)) {
      const items = collectionChanges(before ? JSON.parse(before) : { sources: [] }, after ? JSON.parse(after) : { sources: [] })
      return { items, noise: items.length === 0 }
    }
    if (/^profiles\/[^/]+\/[^/]+\.(ini|json)$/.test(file) && before !== undefined && after !== undefined) {
      const names = settingChanges(file, before, after)
      return { ...(names.length ? { summary: list(names, 5) } : {}), noise: names.length === 0 }
    }
  } catch { /* shown as a whole file */ }
  return { noise: false }
}
