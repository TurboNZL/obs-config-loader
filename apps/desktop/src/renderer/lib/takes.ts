/** Which parts of its preset an OBS does NOT take when the preset is put into it. Kept on this computer, per OBS. */
const key = (installId: string) => 'obscl.takes.' + installId
export function skippedParts(installId: string): string[] {
  try { return JSON.parse(localStorage.getItem(key(installId)) ?? '[]') as string[] } catch { return [] }
}
export function setSkippedParts(installId: string, skipped: string[]) { localStorage.setItem(key(installId), JSON.stringify(skipped)) }
