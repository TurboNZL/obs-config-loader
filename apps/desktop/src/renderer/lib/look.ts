import { themeStyle } from 'turbothemes'
import themes from '../../../../../vendor/turbothemes/dist/themes.json'

const STYLE_IDS = new Set((themes as { styles: { id: string }[] }).styles.map((x) => x.id))

/**
 * What to put on an element so it wears a preset's chosen look: the colours (set inline, because only a few palettes are in the stylesheet)
 * and the window style that goes with them (Persona colours get the Persona look, Win11 the Windows 11 look), else the app's own style.
 * Used by the preset's tile and by every installation that follows the preset.
 */
export function presetLook(theme?: string | null): { style?: React.CSSProperties; 'data-ui'?: string } {
  if (!theme) return {}
  const base = theme.replace(/-(dark|light|onyx)$/, '').replace(/^fortnite-(\d)$/, 'fortnite$1')
  const ui = [theme, base].find((x) => STYLE_IDS.has(x)) ?? document.documentElement.getAttribute('data-ui') ?? undefined
  return { style: themeStyle(theme) as React.CSSProperties, 'data-ui': ui }
}
