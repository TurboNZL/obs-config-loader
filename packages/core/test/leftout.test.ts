import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as nodePath from 'node:path'
import { exportBundle } from '../src/export'
import { host as mkHost, install as mkInstall } from './helpers'

describe('leaving out one of two scene collections that show the same name', () => {
  it('leaves out only the one named by its file', () => {
    const home = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'twin-'))
    const cfg = nodePath.join(home, '.config/obs-studio')
    fs.mkdirSync(nodePath.join(cfg, 'basic/scenes'), { recursive: true })
    fs.mkdirSync(nodePath.join(cfg, 'basic/profiles/P'), { recursive: true })
    fs.writeFileSync(nodePath.join(cfg, 'basic/profiles/P/basic.ini'), '[General]\nName=P\n')
    for (const f of ['November 2026', 'November_20262']) fs.writeFileSync(nodePath.join(cfg, 'basic/scenes', f + '.json'), JSON.stringify({ name: 'November 2026', sources: [{ id: 'scene', name: f, uuid: f, settings: { items: [] } }], scene_order: [{ name: f }], current_scene: f }))
    const host = mkHost('linux', home)
    const install = mkInstall(cfg)
    const both = exportBundle({ host, install, appVersion: 't' })
    expect(both.manifest.collections).toHaveLength(2)
    const one = exportBundle({ host, install, appVersion: 't', exclude: { collections: ['November_20262'] } })
    expect(one.manifest.collections.map((c) => c.id)).toEqual(['november-2026'])
    const byName = exportBundle({ host, install, appVersion: 't', exclude: { collections: ['November 2026'] } })
    expect(byName.manifest.collections.map((c) => c.id)).toEqual(['november-20262'])
  })
})
