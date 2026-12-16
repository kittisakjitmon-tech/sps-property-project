import { useId, useMemo, useState } from 'react'
import { Download, Loader2, X } from 'lucide-react'
import VirtualList from './VirtualList'
import { isPropertyGroup, normalizeGroupUrl } from './groupPostText'

const chip = 'min-h-[44px] rounded-lg px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700'

// Lists the groups the logged-in Facebook account has joined (read by the extension)
// so the team can tick the ones to add. House and property groups are shown first and
// ticked already; other groups stay available under "ทุกกลุ่ม".
export default function ImportGroups({ scan, onScan, onClose, savedGroups, onAdd, disabled }) {
  const id = useId()
  const [filter, setFilter] = useState('')
  const [scope, setScope] = useState('property')
  // Ticks the person changed: url -> true/false. Anything not here uses the default (ticked when it is a house group).
  const [changed, setChanged] = useState(() => new Map())
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  const savedUrls = useMemo(() => new Set(savedGroups.map(g => g.url)), [savedGroups])
  const found = useMemo(() => (scan.groups || [])
    .map(g => ({ ...g, url: normalizeGroupUrl(g.url), property: isPropertyGroup(g.name) }))
    .filter(g => g.url)
    .sort((a, b) => Number(b.property) - Number(a.property)), [scan.groups])
  const propertyCount = found.filter(g => g.property).length
  const onlyProperty = scope === 'property' && propertyCount > 0
  const visible = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return found.filter(g => (!onlyProperty || g.property) && words.every(w => g.name.toLowerCase().includes(w)))
  }, [found, filter, onlyProperty])

  const isPicked = g => !savedUrls.has(g.url) && (changed.has(g.url) ? changed.get(g.url) : g.property)
  const picked = found.filter(isPicked)
  const pickable = visible.filter(g => !savedUrls.has(g.url))

  function setMany(groups, value) {
    setChanged(prev => {
      const next = new Map(prev)
      groups.forEach(g => next.set(g.url, value))
      return next
    })
  }

  async function add() {
    setSaving(true)
    try {
      const count = await onAdd(picked)
      setNotice(`เพิ่มแล้ว ${count} กลุ่ม`)
      setChanged(new Map())
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  if (!scan.groups) {
    return (
      <div className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3">
        <p className="text-xs text-slate-600">ให้ Extension เปิดหน้า &quot;กลุ่มของคุณ&quot; ใน Facebook แล้วรวบรวมรายชื่อกลุ่มที่บัญชีนี้เข้าร่วมไว้ (อ่านอย่างเดียว ไม่โพสอะไร) ระบบจะติ๊กกลุ่มบ้านและอสังหาไว้ให้</p>
        <button type="button" onClick={onScan} disabled={disabled || scan.running} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-blue-300 px-4 text-sm font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
          {scan.running ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          {scan.running ? 'กำลังดึงรายชื่อกลุ่มจาก Facebook…' : 'ดึงกลุ่มจาก Facebook ของฉัน'}
        </button>
        {scan.error && <p role="alert" className="text-xs text-red-700">{scan.error}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-900">พบ {found.length} กลุ่มใน Facebook <span className="font-normal text-slate-600">(กลุ่มบ้าน/อสังหา {propertyCount})</span></p>
        <button type="button" onClick={onClose} aria-label="ปิดรายชื่อกลุ่มจาก Facebook" className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><X size={16} aria-hidden="true" /></button>
      </div>

      {propertyCount > 0 && propertyCount < found.length && (
        <div role="group" aria-label="กลุ่มที่แสดง" className="flex flex-wrap gap-1">
          <button type="button" aria-pressed={onlyProperty} onClick={() => setScope('property')} className={`${chip} ${onlyProperty ? 'bg-blue-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>กลุ่มบ้าน/อสังหา ({propertyCount})</button>
          <button type="button" aria-pressed={!onlyProperty} onClick={() => setScope('all')} className={`${chip} ${!onlyProperty ? 'bg-blue-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>ทุกกลุ่ม ({found.length})</button>
        </div>
      )}
      {propertyCount === 0 && found.length > 0 && <p className="text-xs text-slate-600">ไม่พบชื่อกลุ่มที่เกี่ยวกับบ้าน ติ๊กกลุ่มที่ต้องการเอง</p>}

      <label htmlFor={`${id}-filter`} className="sr-only">ค้นหากลุ่ม</label>
      <input id={`${id}-filter`} value={filter} onChange={e => setFilter(e.target.value)} placeholder="กรองชื่อกลุ่ม เช่น ชลบุรี…" autoComplete="off" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
      <div className="flex flex-wrap gap-2 text-xs">
        <button type="button" onClick={() => setMany(pickable, true)} className="min-h-[44px] rounded-lg px-2 text-blue-900 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">เลือกที่แสดงทั้งหมด ({pickable.length})</button>
        <button type="button" onClick={() => setMany(found, false)} className="min-h-[44px] rounded-lg px-2 text-slate-600 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ล้างที่เลือก</button>
      </div>
      <VirtualList
        items={visible}
        label="กลุ่มที่เข้าร่วมใน Facebook"
        renderRow={group => {
          const saved = savedUrls.has(group.url)
          return (
            <label className="flex h-full items-center gap-2 border-b border-slate-100 bg-white px-3 text-sm">
              <input type="checkbox" checked={saved || isPicked(group)} disabled={saved} onChange={() => setMany([group], !isPicked(group))} className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{group.name}</span>
              {saved
                ? <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">มีในรายชื่อของคุณแล้ว</span>
                : !onlyProperty && group.property && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">บ้าน/อสังหา</span>}
            </label>
          )
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={add} disabled={!picked.length || saving} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
          {saving ? 'กำลังเพิ่ม…' : `เพิ่มกลุ่มที่เลือก (${picked.length})`}
        </button>
        <p aria-live="polite" className="text-xs text-slate-700">{notice}</p>
      </div>
    </div>
  )
}
