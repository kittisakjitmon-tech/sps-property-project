import { createContext, useContext, useId, useRef } from 'react'

// Accessible tabs as compound components:
// <Tabs value onChange><Tabs.List label><Tabs.Tab value>…</Tabs.Tab></Tabs.List><Tabs.Panel value>…</Tabs.Panel></Tabs>
const TabsContext = createContext(null)

function useTabs() {
  const context = useContext(TabsContext)
  if (!context) throw new Error('Tabs.* must be inside <Tabs>')
  return context
}

export default function Tabs({ value, onChange, children }) {
  const baseId = useId()
  return <TabsContext.Provider value={{ value, onChange, baseId }}>{children}</TabsContext.Provider>
}

Tabs.List = function TabList({ label, children }) {
  const ref = useRef(null)
  // Arrow keys move between tabs (roving focus).
  function onKeyDown(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const tabs = [...ref.current.querySelectorAll('[role="tab"]')]
    const index = tabs.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    event.preventDefault()
    tabs[next]?.focus()
    tabs[next]?.click()
  }
  return <div ref={ref} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-slate-200">{children}</div>
}

Tabs.Tab = function Tab({ value, children }) {
  const { value: current, onChange, baseId } = useTabs()
  const selected = current === value
  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={selected}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={selected ? 0 : -1}
      onClick={() => onChange(value)}
      className={`min-h-[44px] shrink-0 border-b-2 px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${selected ? 'border-blue-900 text-blue-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
    >
      {children}
    </button>
  )
}

Tabs.Panel = function TabPanel({ value, children }) {
  const { value: current, baseId } = useTabs()
  if (current !== value) return null
  return <div role="tabpanel" id={`${baseId}-panel-${value}`} aria-labelledby={`${baseId}-tab-${value}`} className="space-y-3 pt-3">{children}</div>
}
