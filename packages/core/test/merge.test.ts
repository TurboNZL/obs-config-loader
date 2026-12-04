import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as nodePath from 'node:path'
import { captureLive, initRepo, readBundleDir, removeLayoutFromObs, removeOutputFromObs, removeSceneLayout, RenameError } from '../src/index.js'
import { host, install, makeSource } from './helpers.js'

let tmp: string
beforeEach(() => { tmp = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'obscl-merge-')) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

function setup() {
  const home = nodePath.join(tmp, 'home')
  const { cfg } = makeSource(home)
  return { home, cfg, dir: nodePath.join(tmp, 'repo'), h: host('linux', home), inst: install(cfg) }
}
const layoutFile = (cfg: string, f: string) => nodePath.join(cfg, 'basic', 'scenes', f + '.json')
/** A second layout/profile that shows the same name as the first (what two stray look-alikes in OBS are). */
function addTwin(cfg: string) {
  const j = JSON.parse(fs.readFileSync(layoutFile(cfg, 'Main'), 'utf8'))
  fs.writeFileSync(layoutFile(cfg, 'Main2'), JSON.stringify({ ...j, name: 'Main' }))
  const d = nodePath.join(cfg, 'basic', 'profiles', 'Main_copy')
  fs.cpSync(nodePath.join(cfg, 'basic', 'profiles', 'Main'), d, { recursive: true })
}

describe('removing a part from OBS too', () => {
  it('deletes by exact file name, leaving the look-alike alone, and refuses the one OBS opens with', () => {
    const { cfg } = setup()
    addTwin(cfg)
    expect(removeLayoutFromObs(cfg, 'Main2')).toBe(true)
    expect(fs.existsSync(layoutFile(cfg, 'Main'))).toBe(true)
    expect(fs.existsSync(layoutFile(cfg, 'Main2'))).toBe(false)
    expect(removeLayoutFromObs(cfg, 'Main2')).toBe(false)
    expect(() => removeLayoutFromObs(cfg, 'Main')).toThrow(RenameError)
    expect(removeOutputFromObs(cfg, 'Main_copy')).toBe(true)
    expect(fs.existsSync(nodePath.join(cfg, 'basic/profiles/Main'))).toBe(true)
    expect(() => removeOutputFromObs(cfg, 'Main')).toThrow(RenameError)
  })

  it('a removed look-alike stays gone from the preset after the next save', async () => {
    const { cfg, dir, h, inst } = setup()
    addTwin(cfg)
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    const m = readBundleDir(dir, { keepMissing: true }).manifest
    expect(m.collections.length).toBe(2)
    const twin = m.collections.find((c) => c.fileName === 'Main2')!
    removeSceneLayout(dir, twin.id)
    removeLayoutFromObs(cfg, 'Main2')
    await captureLive({ host: h, install: inst, dir })
    expect(readBundleDir(dir, { keepMissing: true }).manifest.collections.map((c) => c.fileName ?? c.name)).toEqual(['Main'])
  })
})

describe('merging changes one by one', () => {
  it('keeps the preset’s version of chosen files and takes OBS’s for the rest', async () => {
    const { cfg, dir, h, inst } = setup()
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    // OBS changes the layout and the output settings
    const lf = layoutFile(cfg, 'Main')
    const j = JSON.parse(fs.readFileSync(lf, 'utf8')); j.current_scene = 'Other'; fs.writeFileSync(lf, JSON.stringify(j))
    const ini = nodePath.join(cfg, 'basic/profiles/Main/basic.ini')
    fs.appendFileSync(ini, '\n[Video]\nBaseCX=1920\n')
    const r = await captureLive({ host: h, install: inst, dir, dryRun: true })
    expect(r.status === 'changes' && r.files).toEqual(expect.arrayContaining(['collections/main.json', 'profiles/main/basic.ini']))
    const done = await captureLive({ host: h, install: inst, dir, keepPresetFiles: ['collections/main.json'] })
    expect(done.status).toBe('committed')
    expect(JSON.parse(fs.readFileSync(nodePath.join(dir, 'collections/main.json'), 'utf8')).current_scene).toBe('Scene')
    expect(fs.readFileSync(nodePath.join(dir, 'profiles/main/basic.ini'), 'utf8')).toContain('BaseCX=1920')
  })

  it('leaves out a layout OBS added when asked, and keeps one OBS removed, with the manifest agreeing', async () => {
    const { cfg, dir, h, inst } = setup()
    addTwin(cfg)
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    // OBS drops the twin and adds a brand-new layout
    fs.rmSync(layoutFile(cfg, 'Main2'))
    const j = JSON.parse(fs.readFileSync(layoutFile(cfg, 'Main'), 'utf8'))
    fs.writeFileSync(layoutFile(cfg, 'Fresh'), JSON.stringify({ ...j, name: 'Fresh' }))
    await captureLive({ host: h, install: inst, dir, keepPresetFiles: ['collections/main2.json', 'collections/fresh.json'] })
    const m = readBundleDir(dir, { keepMissing: true }).manifest
    expect(m.collections.map((c) => c.id).sort()).toEqual(['main', 'main2'])
    expect(fs.existsSync(nodePath.join(dir, 'collections/fresh.json'))).toBe(false)
    expect(fs.existsSync(nodePath.join(dir, 'collections/main2.json'))).toBe(true)
  })
})
