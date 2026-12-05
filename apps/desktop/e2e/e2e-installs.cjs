// End-to-end run of the Installations tab: an OBS follows one preset, ONE button adds its work to the preset, a clash is kept as an issue
// (warning above the OBS, a number on Presets) and answered in a plain screen, and an OBS belongs to one preset only.
//   xvfb-run -a node e2e/e2e-installs.cjs     (after `pnpm --filter @obs-config-loader/desktop build`)
const { _electron: electron } = require('playwright')
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process')
const APP = path.resolve(__dirname, '..')
const check = (name, cond) => { console.log(cond ? '  ok  ' : '  FAIL', name); if (!cond) process.exitCode = 1 }
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim()

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-installs-'))
const home = path.join(root, 'home')
const cfg = path.join(home, '.var/app/com.obsproject.Studio/config/obs-studio')
fs.mkdirSync(path.join(cfg, 'basic/scenes'), { recursive: true })
fs.mkdirSync(path.join(cfg, 'basic/profiles/Main'), { recursive: true })
fs.mkdirSync(path.join(home, '.local/share/flatpak/app/com.obsproject.Studio'), { recursive: true })
fs.writeFileSync(path.join(home, '.gitconfig'), '[user]\n\tname = E2E\n\temail = e2e@example.com\n')
const scenePath = path.join(cfg, 'basic/scenes/Main.json')
const readScene = () => JSON.parse(fs.readFileSync(scenePath, 'utf8'))
const writeScene = (j) => fs.writeFileSync(scenePath, JSON.stringify(j))
writeScene({ name: 'Main', current_scene: 'Scene', scene_order: [{ name: 'Scene' }], sources: [
  { id: 'scene', name: 'Scene', uuid: 'u-s', settings: { items: [{ name: 'Backdrop', visible: true }] } },
  { id: 'color_source', name: 'Backdrop', uuid: 'u-b', settings: { color: 1 } } ] })
fs.writeFileSync(path.join(cfg, 'basic/profiles/Main/basic.ini'), '[General]\nName=Main\n')
fs.writeFileSync(path.join(cfg, 'global.ini'), '[General]\nLastVersion=520093697\n')
fs.writeFileSync(path.join(cfg, 'user.ini'), '[Basic]\nProfile=Main\nProfileDir=Main\nSceneCollection=Main\nSceneCollectionFile=Main\n')

;(async () => {
  const app = await electron.launch({
    executablePath: process.env.OBSCL_PACKAGED || APP + '/node_modules/electron/dist/electron',
    args: [...(process.env.OBSCL_PACKAGED ? [] : [APP]), '--no-sandbox', '--user-data-dir=' + path.join(root, 'ud')],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: '', XDG_DOCUMENTS_DIR: path.join(home, 'Documents') },
  })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  await page.setViewportSize({ width: 1100, height: 1000 })
  await page.waitForSelector('text=Flatpak')

  console.log('1. Installations is where the app opens, and presets are made from the Presets tab')
  check('the app opens on Installations', (await page.locator('h1:has-text("Installations")').count()) > 0)
  const insts = await page.evaluate(() => window.obsLoader.installs.list())
  const inst = insts.find((i) => i.kind === 'flatpak')
  const folder = path.join(root, 'presets', 'E2E')
  const made = await page.evaluate(([i, f]) => window.obsLoader.repos.create({ installId: i, name: 'E2E', folder: f, link: false }), [inst.id, folder])
  check('a preset was made from this OBS (not linked yet)', made.ok === true)
  await page.click('button:has-text("Refresh")')
  const pickPreset = async (name) => { await page.locator('button[aria-label^="Link "][aria-label$=" to a preset"]').first().click(); const d = page.locator('div[role="dialog"][aria-label="Choose a preset"]'); await d.waitFor(); await (name === null ? d.locator('button:text-is("Unlink")') : d.locator(`button:has-text("${name}")`).first()).click(); await d.waitFor({ state: 'detached' }) }
  await page.locator('button[aria-label^="Link "]').first().waitFor()
  check('the OBS says no preset is linked yet and offers to link one', (await page.locator('text=No preset linked').count()) > 0 && (await page.locator('button:has-text("Add my changes")').count()) === 0)

  console.log('2. choose the preset: one button adds the work, with nothing to wait for')
  await pickPreset('E2E')
  const add = page.locator('button:has-text("Add my changes to “E2E”")')
  await page.waitForSelector('text=/Up to date with/')
  check('nothing to add: there is no "Add my changes" button', (await add.count()) === 0)
  const j = readScene(); j.sources.push({ id: 'scene', name: 'Fortnite', uuid: 'u-fn', settings: { items: [] } }); j.scene_order.push({ name: 'Fortnite' }); writeScene(j)
  await page.click('button:has-text("Refresh")')
  await add.waitFor()
  await add.click()
  await page.waitForSelector('text=Added your changes to “E2E”')
  check('the new scene is in the preset', fs.readFileSync(path.join(folder, 'collections/main.json'), 'utf8').includes('Fortnite'))

  console.log('3. another computer changed the same thing differently: kept as an issue, not an error')
  const pf = path.join(folder, 'collections/main.json')
  const o = JSON.parse(fs.readFileSync(pf, 'utf8')); o.sources.find((x) => x.name === 'Backdrop').settings.color = 222; fs.writeFileSync(pf, JSON.stringify(o, null, 4) + '\n')
  git(folder, 'commit', '-qam', 'from the other computer')
  const k = readScene(); k.sources.find((x) => x.name === 'Backdrop').settings.color = 111; writeScene(k)
  await page.click('button:has-text("Refresh")')
  await add.waitFor()
  await add.click()
  await page.waitForSelector('text=need your answer')
  check('it did not fail: what could be added was added', (await page.locator('text=Added what could be added').count()) > 0)
  await page.click('button:has-text("Refresh")')
  await page.waitForSelector('text=The linked preset has an issue')
  check('a warning above the OBS says the linked preset has an issue', true)
  check('the Presets tab shows (1)', (await page.locator('nav button:has-text("Presets") >> text=(1)').count()) === 1)

  console.log('4. a plain screen: pick which one to keep')
  await page.click('button:has-text("Sort it out")')
  await page.waitForSelector('[role="dialog"] >> text=pick which one to keep')
  const text = await page.locator('[role="dialog"]').innerText()
  check('it names the thing in words, with both values', /Backdrop/.test(text) && /222/.test(text) && /111/.test(text))
  check('nothing is chosen for the person', await page.locator('[role="dialog"] button:has-text("Keep these choices")').isDisabled())
  await page.locator('[role="dialog"] label:has-text("’s") >> nth=1').click() // the OBS's version
  await page.click('[role="dialog"] button:has-text("Keep these choices")')
  await page.waitForSelector('text=The linked preset has an issue', { state: 'detached' })
  check('the issue is gone', true)
  check('OBS’s version was kept', JSON.parse(fs.readFileSync(pf, 'utf8')).sources.find((x) => x.name === 'Backdrop').settings.color === 111)
  await page.waitForSelector('nav button:has-text("Presets") >> text=(1)', { state: 'detached' })
  check('the Presets tab no longer shows a number', true)

  console.log('5. an OBS belongs to one preset; a preset may have several OBS')
  const other = path.join(root, 'presets', 'Other')
  const m2 = await page.evaluate(([i, f]) => window.obsLoader.repos.create({ installId: i, name: 'Other', folder: f, link: true }), [inst.id, other])
  check('a second preset linked to the same OBS', m2.ok === true)
  const list = await page.evaluate(() => window.obsLoader.repos.list())
  const e2e = list.find((r) => r.name === 'E2E'), oth = list.find((r) => r.name === 'Other')
  check('the OBS moved to the new preset and left the old one', (oth.installIds ?? []).includes(inst.id) && !(e2e.installIds ?? []).includes(inst.id))

  await app.close()
  console.log(process.exitCode ? '\nE2E-INSTALLS FAIL' : '\nE2E-INSTALLS OK')
})().catch((e) => { console.log('E2E-INSTALLS FAIL', e); process.exit(1) })
