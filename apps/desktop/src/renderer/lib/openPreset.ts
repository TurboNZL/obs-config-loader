/** "Edit the linked preset" from an installation: the Presets page opens that preset's manager as soon as its tile appears. */
let wanted: string | null = null
export const requestOpenPreset = (path: string) => { wanted = path }
export function takeOpenRequest(path: string): boolean { if (wanted === path) { wanted = null; return true } return false }
