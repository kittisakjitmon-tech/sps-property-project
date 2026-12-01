import { useState } from 'react'

// Renders only the rows in view (fixed row height), for long lists such as hundreds of groups.
export default function VirtualList({ items, rowHeight = 48, height = 384, overscan = 6, label, renderRow }) {
  const [scrollTop, setScrollTop] = useState(0)
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const last = Math.min(items.length, Math.ceil((scrollTop + height) / rowHeight) + overscan)
  return (
    <div
      role="list"
      aria-label={label}
      onScroll={event => setScrollTop(event.currentTarget.scrollTop)}
      style={{ height: Math.min(height, items.length * rowHeight) }}
      className="overflow-y-auto rounded-lg border border-slate-200"
    >
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        {items.slice(first, last).map((item, i) => (
          <div key={item.url ?? first + i} role="listitem" style={{ position: 'absolute', top: (first + i) * rowHeight, height: rowHeight, left: 0, right: 0 }}>
            {renderRow(item)}
          </div>
        ))}
      </div>
    </div>
  )
}
