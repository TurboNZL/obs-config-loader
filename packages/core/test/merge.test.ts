import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as nodePath from 'node:path'
import { captureLive, initRepo, pendingForObs, readBundleDir, removeLayoutFromObs, removeOutputFromObs, removeSceneLayout, RenameError } from '../src/index.js'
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
    // OBS changes the layout and the profile
    const lf = layoutFile(cfg, 'Main')
    const j = JSON.parse(fs.readFileSync(lf, 'utf8')); j.sources.push({ id: 'color_source', name: 'Extra', uuid: 'u-x', settings: { color: 3 } }); fs.writeFileSync(lf, JSON.stringify(j))
    const ini = nodePath.join(cfg, 'basic/profiles/Main/basic.ini')
    fs.appendFileSync(ini, '\n[Video]\nBaseCX=1920\n')
    const r = await captureLive({ host: h, install: inst, dir, dryRun: true })
    expect(r.status === 'changes' && r.files).toEqual(expect.arrayContaining(['collections/main.json', 'profiles/main/basic.ini']))
    const done = await captureLive({ host: h, install: inst, dir, keepPresetFiles: ['collections/main.json'] })
    expect(done.status).toBe('committed')
    expect(JSON.parse(fs.readFileSync(nodePath.join(dir, 'collections/main.json'), 'utf8')).current_scene).toBe('Scene')
    expect(fs.readFileSync(nodePath.join(dir, 'profiles/main/basic.ini'), 'utf8')).toContain('BaseCX=1920')
    // what the preset kept is still an update this OBS does not have yet (the preset's version differs from what OBS holds)
    expect(await pendingForObs(dir, inst)).toEqual(['collections/main.json'])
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

import { mergeJson, commitAll } from '../src/index.js'

describe('merging by scene, not by line', () => {
  const scene = (name: string, uuid: string) => ({ id: 'scene', name, uuid, settings: { items: [] } })
  it('combines two scenes added on different computers, and still reports the same setting changed two ways', () => {
    const base = { name: 'C', current_scene: 'A', sources: [scene('A', 'a')] }
    const win = { ...base, current_scene: 'Fortnite', sources: [scene('A', 'a'), scene('Fortnite', 'f')] }
    const lin = { ...base, current_scene: 'Minecraft', sources: [scene('A', 'a'), scene('Minecraft', 'm')] }
    const r = mergeJson(base, win, lin)
    expect(r.clashes).toEqual([])
    expect((r.value as any).sources.map((s: any) => s.name).sort()).toEqual(['A', 'Fortnite', 'Minecraft'])

    const ba = { sources: [{ id: 'window_capture', name: 'Game', uuid: 'g', settings: { w: 1920 } }] }
    const one = { sources: [{ ...ba.sources[0], settings: { w: 2560 } }] }
    const two = { sources: [{ ...ba.sources[0], settings: { w: 1280 } }] }
    const c = mergeJson(ba, one, two)
    expect(c.clashes.length).toBe(1)
    expect(c.clashes[0].where).toContain('Source “Game”')
    // only one side changed a setting: it just updates
    expect(mergeJson(ba, one, ba).clashes).toEqual([])
    expect((mergeJson(ba, one, ba).value as any).sources[0].settings.w).toBe(2560)
  })

  it('a save from OBS combines with a different scene that came from GitHub', async () => {
    const { cfg, dir, h, inst } = setup()
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    const add = (file: string, name: string) => {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'))
      j.sources.push({ id: 'scene', name, uuid: 'u-' + name, settings: { items: [] } })
      fs.writeFileSync(file, JSON.stringify(j, null, 4) + '\n')
    }
    // "GitHub" (the preset) gets a Minecraft scene; OBS gets a Fortnite scene next to it
    add(nodePath.join(dir, 'collections/main.json'), 'Minecraft')
    await commitAll(dir, 'Minecraft from the other computer')
    add(layoutFile(cfg, 'Main'), 'Fortnite')
    const r = await captureLive({ host: h, install: inst, dir })
    expect(r.status).toBe('committed')
    const names = JSON.parse(fs.readFileSync(nodePath.join(dir, 'collections/main.json'), 'utf8')).sources.map((s: any) => s.name)
    expect(names).toEqual(expect.arrayContaining(['Minecraft', 'Fortnite']))
  })
})

describe('choosing scene by scene', () => {
  it('lists scenes and sources by name, and keeps the preset’s version of just the ones chosen', async () => {
    const { cfg, dir, h, inst } = setup()
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    const f = layoutFile(cfg, 'Main')
    const j = JSON.parse(fs.readFileSync(f, 'utf8'))
    j.sources.push({ id: 'scene', name: 'Fortnite', uuid: 'u-fn', settings: { items: [] } })
    j.sources.find((s: any) => s.name === 'Chat').settings.css = 'b{}'
    fs.writeFileSync(f, JSON.stringify(j))
    const dry = await captureLive({ host: h, install: inst, dir, dryRun: true, withDiff: true })
    const items = dry.status === 'changes' ? dry.details!.find((d) => d.file === 'collections/main.json')!.items! : []
    expect(items.map((i) => `${i.status}:${i.label}`)).toEqual(['added:Scene “Fortnite”', 'changed:Source “Chat”'])
    await captureLive({ host: h, install: inst, dir, keepPresetParts: { 'collections/main.json': ['u-chat'] } })
    const saved = JSON.parse(fs.readFileSync(nodePath.join(dir, 'collections/main.json'), 'utf8'))
    expect(saved.sources.map((s: any) => s.name)).toContain('Fortnite')
    expect(saved.sources.find((s: any) => s.name === 'Chat').settings.css).toBe('a{}')
  })
})

describe('answering a clash', () => {
  it('reports it in words, and a later save with the answer finishes the merge with just that choice', async () => {
    const { cfg, dir, h, inst } = setup()
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    const setCss = (file: string, v: string) => {
      const j = JSON.parse(fs.readFileSync(file, 'utf8')); j.sources.find((s: any) => s.name === 'Chat').settings.css = v
      fs.writeFileSync(file, JSON.stringify(j, null, 4) + '\n')
    }
    setCss(nodePath.join(dir, 'collections/main.json'), 'from-preset')
    await commitAll(dir, 'preset edit')
    setCss(layoutFile(cfg, 'Main'), 'from-obs')
    const r = await captureLive({ host: h, install: inst, dir })
    expect(r.status).toBe('conflict')
    const c = r.status === 'conflict' ? r.clashes![0] : undefined
    expect(c?.id).toBeTruthy()
    expect(c?.ours).toBe('from-preset'); expect(c?.theirs).toBe('from-obs')
    const done = await captureLive({ host: h, install: inst, dir, resolutions: { [c!.id!]: 'theirs' } })
    expect(done.status).toBe('committed')
    expect(JSON.parse(fs.readFileSync(nodePath.join(dir, 'collections/main.json'), 'utf8')).sources.find((s: any) => s.name === 'Chat').settings.css).toBe('from-obs')
  })
})

describe('what is shown as changed is only what a person changed', () => {
  it('a screen-capture permission token and the selected scene are not changes; a real setting is, and it says which', async () => {
    const { dir, h, inst, cfg } = setup()
    await initRepo(dir)
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    const lf = layoutFile(cfg, 'Main')
    const j = JSON.parse(fs.readFileSync(lf, 'utf8'))
    j.sources.push({ id: 'pipewire-screen-capture-source', name: 'Cap', uuid: 'u-cap', settings: { RestoreToken: 'a', width: 100 } })
    fs.writeFileSync(lf, JSON.stringify(j))
    await captureLive({ host: h, install: inst, dir, name: 'P' })
    // OBS asks for the permission again (new token) and another scene is selected: nobody changed anything
    const k = JSON.parse(fs.readFileSync(lf, 'utf8'))
    k.sources.find((x: any) => x.uuid === 'u-cap').settings.RestoreToken = 'b'; k.current_scene = 'Other'
    fs.writeFileSync(lf, JSON.stringify(k))
    expect(await captureLive({ host: h, install: inst, dir, dryRun: true, withDiff: true })).toEqual({ status: 'unchanged' })
    // a real edit shows up with its name and what about it changed
    k.sources.find((x: any) => x.uuid === 'u-cap').settings.width = 200
    fs.writeFileSync(lf, JSON.stringify(k))
    const dry = await captureLive({ host: h, install: inst, dir, dryRun: true, withDiff: true })
    if (dry.status !== 'changes') throw new Error('expected changes')
    expect(dry.details!.find((d) => d.file === 'collections/main.json')!.items).toEqual([{ key: 'u-cap', label: 'Source “Cap”', status: 'changed', what: 'changed: width' }])
  })
})
