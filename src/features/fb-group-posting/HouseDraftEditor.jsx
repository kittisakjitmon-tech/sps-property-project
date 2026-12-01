import { useId } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { MAX_IMAGES, propertyImages } from './houseDrafts'

// Images and text for one house in the run.
export default function HouseDraftEditor({ property, draft, onToggleImage, onText, onRemove, disabled }) {
  const id = useId()
  const all = propertyImages(property)
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm text-slate-700">{draft.code} · {property?.title}</p>
        <button type="button" onClick={onRemove} disabled={disabled} aria-label={`เอาบ้าน ${draft.code} ออก`} className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600">
          <Trash2 size={16} aria-hidden="true" />เอาออก
        </button>
      </div>
      <p className="text-xs font-medium text-slate-700">รูป ({draft.images.length}/{MAX_IMAGES})</p>
      {!all.length && <p className="text-sm text-slate-500">ประกาศนี้ไม่มีรูป จะโพสเฉพาะข้อความ</p>}
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
        {all.map((url, index) => {
          const on = draft.images.includes(url)
          return (
            <li key={url}>
              <button type="button" onClick={() => onToggleImage(url)} disabled={disabled} aria-pressed={on} aria-label={`รูปที่ ${index + 1}${on ? ' (เลือกแล้ว)' : ''}`} className={`relative block aspect-square w-full overflow-hidden rounded-lg ring-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${on ? 'ring-blue-700' : 'opacity-50 ring-transparent'}`}>
                <img src={url} alt="" width={120} height={120} loading="lazy" className="h-full w-full object-cover" />
                {on && <span className="absolute right-1 top-1 rounded-full bg-blue-700 p-0.5 text-white"><Check size={12} aria-hidden="true" /></span>}
              </button>
            </li>
          )
        })}
      </ul>
      <label htmlFor={`${id}-text`} className="block text-xs font-medium text-slate-700">ข้อความของบ้านนี้</label>
      <textarea id={`${id}-text`} value={draft.text} onChange={e => onText(e.target.value)} disabled={disabled} rows={10} className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
    </div>
  )
}
