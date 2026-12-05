import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'

export interface ManagerTab { id: string; label: string; icon?: IconName; /** A small count or word beside the name (for example "2"). */ badge?: string; content: ReactNode }

/**
 * A big popup with one tab per topic (instead of one long page). Only the open tab is drawn. `ariaLabel` is what tests and screen
 * readers call the dialog; the close button is "Hide details".
 */
export function ManagerDialog({ title, icon, ariaLabel, tabs, initial, onClose, sidebarFooter }: { /** Shown at the bottom of the tab list (for example a shortcut to something related). */ sidebarFooter?: ReactNode; title: string; icon?: IconName; ariaLabel: string; tabs: ManagerTab[]; initial?: string; onClose: () => void }) {
  const [tab, setTab] = useState(tabs.some((t) => t.id === initial) ? initial! : tabs[0]?.id)
  const current = tabs.find((t) => t.id === tab) ?? tabs[0]
  return createPortal(
    <div className="modal-backdrop z-40 flex items-stretch justify-center p-4 bg-black/50" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="card w-full max-w-5xl flex flex-col min-h-0 overflow-hidden" role="dialog" aria-modal="true" aria-label={ariaLabel}>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
          {icon && <Icon name={icon} size={18} className="text-muted" />}
          <h2 className="font-semibold flex-1 truncate">{title}</h2>
          <button className="btn btn-ghost px-2 py-1" aria-label="Hide details" onClick={onClose}><Icon name="x" size={14} /> Close</button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
 {tabs.length > 1 && <div className="sm:w-52 shrink-0 sm:border-r border-b sm:border-b-0 border-line flex sm:flex-col min-h-0"><div role="tablist" aria-label="Sections" aria-orientation="vertical" className="p-2 flex sm:flex-col gap-1 overflow-auto flex-1 min-h-0">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === current?.id} aria-current={t.id === current?.id ? 'page' : undefined} className={'bt-nav text-left px-3 py-2 flex items-center gap-2 text-sm whitespace-nowrap ' + (t.id === current?.id ? 'is-active font-semibold' : '')} onClick={() => setTab(t.id)}>
                {t.icon && <Icon name={t.icon} size={15} className="text-muted shrink-0" />}
                <span className="flex-1">{t.label}</span>
                {t.badge && <span className="chip text-xs px-1.5">{t.badge}</span>}
              </button>
            ))}
          </div>{sidebarFooter && <div className="p-2 border-t border-line">{sidebarFooter}</div>}</div>}
          <div role="tabpanel" aria-label={current?.label} className="relative flex-1 overflow-y-auto p-5 space-y-5 min-w-0">{current?.content}</div>
        </div>
      </div>
    </div>,
    document.body
  )
}
