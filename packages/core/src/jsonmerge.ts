/**
 * A three-way merge of OBS's JSON files (scene collections, profile files) that works on the things inside them, not on lines of text.
 * Two computers that changed DIFFERENT scenes, sources or settings of the same scene collection merge by themselves; only the very same
 * setting changed to two different values is a clash. Git's own line merge cannot do this (it sees one file and neighbouring lines).
 */

export interface MergeClash {
  /** Stable name of this clash (`file::path`), set by the caller that knows the file. Choices are made by it. */
  id?: string
  /** The file it is in. */
  file?: string
  /** Where, in words: `Scene “Minecraft” › Source “Game Capture” › capture_window`. */
  where: string
  /** Path of keys to the value (array items are addressed by their key, see `keyedBy`). */
  path: string[]
  ours: unknown
  theirs: unknown
  base: unknown
  /** One side deleted it while the other changed it. */
  deleted?: 'ours' | 'theirs'
}

export interface MergeOptions {
  /** Settle every clash this way instead of reporting it. */
  prefer?: 'ours' | 'theirs'
  /** Settings that only say what was last selected (current scene…): never a real clash, the given side wins. Default `theirs`. */
  soft?: 'ours' | 'theirs'
  /** Decide a clash the person already answered; undefined = still open. */
  decide?: (c: MergeClash) => 'ours' | 'theirs' | undefined
}

/** Values that only record what was last looked at, not what is set up. */
export const SOFT_KEYS = new Set(['current_scene', 'current_program_scene', 'current_transition', 'preview_locked', 'transition_duration'])

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'
  if (isObj(v)) return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  return JSON.stringify(v) ?? 'undefined'
}
export const sameJson = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)

/** A field that names each item of these lists uniquely (so the lists can be merged item by item), or undefined. */
function keyField(...lists: unknown[][]): string | undefined {
  for (const f of ['uuid', 'id', 'name']) {
    let ok = true
    for (const l of lists) {
      const seen = new Set<string>()
      for (const it of l) {
        const k = isObj(it) ? it[f] : undefined
        if (typeof k !== 'string' && typeof k !== 'number') { ok = false; break }
        if (seen.has(String(k))) { ok = false; break }
        seen.add(String(k))
      }
      if (!ok) break
    }
    if (ok && lists.some((l) => l.length)) return f
  }
  return undefined
}

function itemLabel(listName: string, it: Record<string, unknown>): string {
  const name = typeof it.name === 'string' ? it.name : undefined
  if (listName === 'sources') return `${it.id === 'scene' ? 'Scene' : 'Source'} “${name ?? it.uuid}”`
  if (listName === 'items') return `Item “${name ?? it.id}”`
  return name ? `“${name}”` : String(it.uuid ?? it.id)
}

export function mergeJson(base: unknown, ours: unknown, theirs: unknown, o: MergeOptions = {}): { value: unknown; clashes: MergeClash[] } {
  const clashes: MergeClash[] = []
  const soft = o.soft ?? 'theirs'

  const clash = (where: string[], path: string[], b: unknown, a: unknown, t: unknown, deleted?: 'ours' | 'theirs'): unknown => {
    if (o.prefer) return o.prefer === 'ours' ? a : t
    const c: MergeClash = { where: where.join(' › '), path, base: b, ours: a, theirs: t, ...(deleted ? { deleted } : {}) }
    const d = o.decide?.(c)
    if (d) return d === 'ours' ? a : t
    clashes.push(c)
    return a
  }

  const go = (b: unknown, a: unknown, t: unknown, where: string[], path: string[], key: string, listName: string): unknown => {
    if (sameJson(a, t)) return a
    if (sameJson(b, a)) return t
    if (sameJson(b, t)) return a
    if (SOFT_KEYS.has(key)) return soft === 'ours' ? a : t
    if (isObj(a) && isObj(t)) {
      const bb = isObj(b) ? b : {}
      const out: Record<string, unknown> = {}
      for (const k of [...Object.keys(a), ...Object.keys(t).filter((x) => !(x in a))]) {
        const inA = k in a, inT = k in t, inB = k in bb
        if (inA && inT) out[k] = go(bb[k], a[k], t[k], [...where, ...(typeof a[k] === 'object' ? [] : [k])], [...path, k], k, k)
        else if (inA) { // theirs lacks it
          if (!inB) out[k] = a[k]
          else if (sameJson(bb[k], a[k])) continue
          else { out[k] = clash([...where, k], [...path, k], bb[k], a[k], undefined, 'theirs') }
        } else { // ours lacks it
          if (!inB) out[k] = t[k]
          else if (sameJson(bb[k], t[k])) continue
          else { const v = clash([...where, k], [...path, k], bb[k], undefined, t[k], 'ours'); if (v !== undefined) out[k] = v }
        }
      }
      return out
    }
    if (Array.isArray(a) && Array.isArray(t)) {
      const bb = Array.isArray(b) ? b : []
      const f = keyField(a, t, bb)
      if (f) {
        const idx = (l: unknown[]) => new Map<string, Record<string, unknown>>((l as Record<string, unknown>[]).map((x) => [String(x[f]), x]))
        const B = idx(bb), A = idx(a), T = idx(t)
        const keep = new Map<string, unknown>()
        for (const k of new Set([...A.keys(), ...T.keys()])) {
          const ia = A.get(k), it = T.get(k), ib = B.get(k)
          const lab = itemLabel(listName, (ia ?? it)!)
          if (ia && it) keep.set(k, go(ib ?? {}, ia, it, [...where, lab], [...path, k], '', ''))
          else if (ia) { // theirs removed or never had it
            if (!ib) keep.set(k, ia)
            else if (sameJson(ib, ia)) continue
            else keep.set(k, clash([...where, lab], [...path, k], ib, ia, undefined, 'theirs'))
          } else if (it) {
            if (!ib) keep.set(k, it)
            else if (sameJson(ib, it)) continue
            else { const v = clash([...where, lab], [...path, k], ib, undefined, it, 'ours'); if (v !== undefined) keep.set(k, v) }
          }
        }
        // the order of whichever side re-ordered, then anything left
        const order = !sameJson(bb.map((x) => (x as Record<string, unknown>)[f]), a.map((x) => (x as Record<string, unknown>)[f])) ? a : t
        const res: unknown[] = []
        for (const x of [...order, ...a, ...t]) {
          const k = String((x as Record<string, unknown>)[f])
          if (keep.has(k)) { res.push(keep.get(k)); keep.delete(k) }
        }
        return res
      }
    }
    return clash(where, path, b, a, t)
  }

  const value = go(base, ours, theirs, [], [], '', '')
  return { value, clashes }
}
