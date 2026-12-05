import { plural } from '../ui'
import { skippedParts } from './takes'

export interface ApplyOutcome { ok: boolean; tone: 'good' | 'warn' | 'bad'; text: string }

/**
 * Put a whole preset into one OBS in one go, with no review. Anything that needs a person (OBS open, an unanswered question)
 * does not apply and says why, so the caller can point to the step-by-step page.
 */
export async function applyPresetTo(presetPath: string, presetName: string, installId: string, installLabel: string): Promise<ApplyOutcome> {
  const skip = skippedParts(installId)
  const why = (text: string): ApplyOutcome => ({ ok: false, tone: 'warn', text: `${text} To go through it step by step, use “Review before applying…” in the preset’s details.` })
  try {
    const b = await window.obsLoader.bundle.openPath(presetPath)
    if (!b || 'error' in b) return { ok: false, tone: 'bad', text: b && 'error' in b ? b.error : 'Could not open the preset.' }
    const [loc, secrets] = await Promise.all([window.obsLoader.locations.load(b.manifest.id), window.obsLoader.secrets.load(b.manifest.id)])
    const req = {
      handle: b.handle, installId, collections: b.manifest.collections.map((c) => c.id).filter((id) => !skip.includes('c:' + id)), profiles: b.manifest.profiles.map((c) => c.id).filter((id) => !skip.includes('p:' + id)),
      variables: Object.fromEntries(Object.entries({ ...loc.variables, ...(skip.includes('keys') ? {} : secrets) }).filter(([, x]) => x !== '')), assetFiles: loc.assets,
      conflict: 'replace' as const, activate: true, preferPipewire: true, sourceChoices: {},
    }
    const plan = await window.obsLoader.import.plan(req)
    if (plan.blockers.length > 0) return why(plan.blockers[0])
    if (plan.missingVariables.some((v) => v.kind !== 'secret' && v.required)) return why('This preset needs an answer (a folder or file) before it can be applied.')
    const r = await window.obsLoader.import.apply(req)
    await window.obsLoader.locations.save(b.manifest.id, { assets: loc.assets, variables: Object.fromEntries(Object.entries(loc.variables)) })
    return { ok: true, tone: 'good', text: `Put “${presetName}” into ${installLabel}.${r.backedUp > 0 ? ` ${plural(r.backedUp, 'file')} it replaced ${r.backedUp === 1 ? 'was' : 'were'} backed up first.` : ''}` }
  } catch (e) { return { ok: false, tone: 'bad', text: (e as Error).message } }
}
