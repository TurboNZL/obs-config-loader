import { Children, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'

/**
 * Cards of different heights in reading order, left to right and then down: nothing is stretched, and a short card does not leave a hole under it. Cards keep their place in one list (they are moved with CSS, never re-created), so a card that is open or being used is not reset.
 */
export function Masonry({ children, gap = 16 }: { children: ReactNode; gap?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const items = Children.toArray(children) as ReactElement[]
  const cols = width < 600 ? 1 : width < 1250 ? 2 : 3
  const colW = width > 0 ? (width - gap * (cols - 1)) / cols : 0

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const watcher = useRef<ResizeObserver | null>(null)
  if (!watcher.current && typeof ResizeObserver !== 'undefined') {
    watcher.current = new ResizeObserver((entries) => {
      setHeights((cur) => {
        let next = cur
        for (const e of entries) {
          const k = (e.target as HTMLElement).dataset.k!
          const h = Math.ceil((e.target as HTMLElement).offsetHeight)
          if (Math.abs((cur[k] ?? 0) - h) > 1) next = { ...next, [k]: h }
        }
        return next
      })
    })
  }
  useEffect(() => () => watcher.current?.disconnect(), [])

  // reading order: card 1, 2, 3 across the first row, then 4, 5, 6 under them (each column only stacks, heights never reorder)
  const totals = Array.from({ length: cols }, () => 0)
  const placed = items.map((it, n) => {
    const k = String(it.key)
    const c = n % cols
    const top = totals[c]
    totals[c] += (heights[k] ?? 260) + gap
    return { it, k, left: c * (colW + gap), top }
  })

  return (
    <div ref={box} className="relative" style={{ height: Math.max(0, ...totals) - (items.length ? gap : 0) }}>
      {width > 0 && placed.map(({ it, k, left, top }) => (
        <div key={k} data-k={k} ref={(el) => { if (el) watcher.current?.observe(el) }} style={{ position: 'absolute', left, top, width: colW }}>{it}</div>
      ))}
    </div>
  )
}
