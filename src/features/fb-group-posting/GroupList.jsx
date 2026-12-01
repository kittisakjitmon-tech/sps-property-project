import { useId, useState } from 'react'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { daysSince } from './groupPostText'

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200'

function lastPostedText(group) {
  const days = daysSince(group.lastPostedAt)
  if (days == null) return 'ยังไม่เคยโพส'
  const when = days === 0 ? 'วันนี้' : `${days} วันก่อน`
  return `โพสล่าสุด ${when}${group.lastPropertyCode ? ` (${group.lastPropertyCode})` : ''}`
}

function AddGroupForm({ onAdd, disabled }) {
  const id = useId()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onAdd({ name, url })
      setName('')
      setUrl('')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-name`} className="mb-1 block text-xs font-medium text-slate-700">ชื่อกลุ่ม</label>
          <input id={`${id}-name`} value={name} onChange={e => setName(e.target.value)} className={input} placeholder="เช่น บ้านมือสองชลบุรี…" autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${id}-url`} className="mb-1 block text-xs font-medium text-slate-700">ลิงก์กลุ่ม</label>
          <input id={`${id}-url`} value={url} onChange={e => setUrl(e.target.value)} className={input} placeholder="https://www.facebook.com/groups/…" inputMode="url" autoComplete="off" required />
        </div>
      </div>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <button type="submit" disabled={disabled || saving} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-blue-300 px-4 text-sm font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
        <Plus size={16} aria-hidden="true" />{saving ? 'กำลังเพิ่ม…' : 'เพิ่มกลุ่ม'}
      </button>
    </form>
  )
}

// Saved groups with a checkbox each; the order here is the posting order.
export default function GroupList({ groups, selected, onToggle, onToggleAll, onAdd, onRemove, disabled }) {
  const [confirmId, setConfirmId] = useState('')
  const allChecked = groups.length > 0 && groups.every(group => selected.has(group.id))

  return (
    <div className="space-y-3">
      {groups.length > 0 && (
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={allChecked} onChange={() => onToggleAll(!allChecked)} disabled={disabled} className="h-4 w-4" />
          เลือกทั้งหมด ({selected.size}/{groups.length})
        </label>
      )}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {groups.length === 0 && <li className="p-3 text-sm text-slate-500">ยังไม่มีกลุ่ม เพิ่มลิงก์กลุ่มด้านล่าง</li>}
        {groups.map(group => {
          const postedToday = daysSince(group.lastPostedAt) === 0
          return (
            <li key={group.id} className="flex items-center gap-2 px-3 py-1">
              <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.has(group.id)} onChange={() => onToggle(group.id)} disabled={disabled} className="h-4 w-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">{group.name}</span>
                  <span className={`block text-xs ${postedToday ? 'text-amber-700' : 'text-slate-500'}`}>{lastPostedText(group)}</span>
                </span>
              </label>
              <a href={group.url} target="_blank" rel="noreferrer" aria-label={`เปิดกลุ่ม ${group.name}`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                <ExternalLink size={16} aria-hidden="true" />
              </a>
              {confirmId === group.id ? (
                <button type="button" onClick={() => { onRemove(group.id); setConfirmId('') }} className="min-h-[44px] rounded-lg bg-red-600 px-3 text-xs font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-800">ยืนยันลบ</button>
              ) : (
                <button type="button" onClick={() => setConfirmId(group.id)} disabled={disabled} aria-label={`ลบกลุ่ม ${group.name}`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600">
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <AddGroupForm onAdd={onAdd} disabled={disabled} />
    </div>
  )
}
