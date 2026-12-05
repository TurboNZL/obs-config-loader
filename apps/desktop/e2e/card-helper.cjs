// A preset tile. Its manager popup is drawn outside the tile (so it is never clipped by the card), so
// anything searched for INSIDE the card is also looked for in that preset's open popup.
// The manager popup shows one tab at a time: before acting on something that is in the popup, open the tab that holds it.
const ACTIONS = ['click', 'waitFor', 'isChecked', 'isEnabled', 'isDisabled', 'fill', 'check', 'uncheck', 'inputValue', 'selectOption', 'innerText', 'isVisible']
function seeking(combined, dlg, inTile, inDlg) {
  const seek = async () => {
    // it may only be a moment away (a list reloading): wait before leaving the tab that is open
    for (let w = 0; w < 6; w++) { if (!(await dlg.count()) || (await inTile.count()) || (await inDlg.count())) return; await dlg.page().waitForTimeout(250) }
    for (let pass = 0; pass < 6; pass++) {
      if (!(await dlg.count()) || (await inTile.count()) || (await inDlg.count())) return
      const tabs = dlg.locator('[role="tab"]')
      for (let n = 0, c = await tabs.count(); n < c; n++) {
        await tabs.nth(n).click()
        for (let w = 0; w < 4; w++) { if (await inDlg.count()) return; await dlg.page().waitForTimeout(250) }
      }
      await dlg.page().waitForTimeout(400)
    }
  }
  return new Proxy(combined, {
    get(t, k) {
      const v = Reflect.get(t, k, t)
      if (ACTIONS.includes(k)) return async (...a) => { const gone = k === 'waitFor' && a[0] && /hidden|detached/.test(a[0].state ?? ''); if (k !== 'isVisible' && !gone) await seek(); return t[k](...a) }
      if (k === 'first' || k === 'last' || k === 'nth') return (...a) => seeking(t[k](...a), dlg, inTile, inDlg)
      return typeof v === 'function' ? v.bind(t) : v
    },
  })
}
module.exports = (page, sel = (n) => `section.card:has(h2:text-is("${n}"))`) => (name) => {
  const tile = page.locator(sel(name))
  const dlg = page.locator(`div[role="dialog"][aria-label="Manage ${name}"], div[role="dialog"][aria-label="Export ${name}"]`)
  return new Proxy(tile, {
    get(t, k) {
      if (k === 'innerText' || k === 'textContent') return async () => (await t[k]()) + '\n' + (await dlg.count() ? (await dlg.allInnerTexts()).join('\n') : '')
      if (k === 'locator') return (sel, o) => seeking(t.locator(sel, o).or(dlg.locator(sel, o)), dlg, t.locator(sel, o), dlg.locator(sel, o))
      const v = Reflect.get(t, k, t)
      return typeof v === 'function' ? v.bind(t) : v
    },
  })
}

// "Add my changes" only exists while there is something to add: wait until the card has finished looking, then press it if it is there.
module.exports.addIfAny = async (card) => {
  await card.page().waitForFunction(() => { const c = document.querySelector('section[aria-label^="Installation"]'); return !!c && !/Checking…/.test(c.innerText) }, null, { timeout: 30000 })
  const b = card.locator('button:has-text("Add my changes")')
  if (await b.count()) { await b.click(); return true }
  return false
}
