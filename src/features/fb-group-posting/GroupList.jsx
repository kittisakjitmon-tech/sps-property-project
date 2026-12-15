import { useId, useMemo, useState } from 'react'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import VirtualList from './VirtualList'
import { daysSince } from './groupPostText'

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200'
const ROW_HEIGHT = 56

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

function toggled(set, id) {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/**
 * The user's saved groups. Normally the ticks choose where to post (in list order).
 * "เลือกกลุ่มที่จะลบ" switches the ticks to choosing groups to delete, with a confirm step.
 */
export default function GroupList({ groups, selected, onSelect, onAdd, onRemove, disabled }) {
  const id = useId()
  const [filter, setFilter] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [marked, setMarked] = useState(() => new Set())
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [notice, setNotice] = useState('')

  const visible = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return groups.filter(group => words.every(word => String(group.name || '').toLowerCase().includes(word)))
  }, [groups, filter])

  // The ticks belong to posting or to deleting, depending on the mode.
  const ticks = deleting ? marked : selected
  const setTicks = deleting ? setMarked : onSelect
  const tickedCount = groups.filter(group => ticks.has(group.id)).length
  const allVisibleTicked = visible.length > 0 && visible.every(group => ticks.has(group.id))
  const markedGroups = groups.filter(group => marked.has(group.id))

  function toggle(groupId) {
    setConfirming(false)
    setTicks(toggled(ticks, groupId))
  }

  function toggleVisible() {
    setConfirming(false)
    const next = new Set(ticks)
    visible.forEach(group => (allVisibleTicked ? next.delete(group.id) : next.add(group.id)))
    setTicks(next)
  }

  function startDeleting() {
    setNotice('')
    setMarked(new Set())
    setConfirming(false)
    setDeleting(true)
  }

  function stopDeleting() {
    setDeleting(false)
    setMarked(new Set())
    setConfirming(false)
  }

  async function removeMarked() {
    const ids = markedGroups.map(group => group.id)
    setRemoving(true)
    try {
      await onRemove(ids)
      setNotice(`ลบแล้ว ${ids.length} กลุ่ม`)
      stopDeleting()
    } catch (failure) {
      setNotice(`ลบไม่สำเร็จ: ${failure.message}`)
      setConfirming(false)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="space-y-3">
      {groups.length > 5 && (
        <>
          <label htmlFor={`${id}-filter`} className="sr-only">ค้นหากลุ่มของฉัน</label>
          <input id={`${id}-filter`} value={filter} onChange={e => setFilter(e.target.value)} placeholder="ค้นหาชื่อกลุ่ม…" autoComplete="off" className={input} />
        </>
      )}

      {deleting && (
        <p className="rounded-lg bg-red-50 p-2 text-xs text-red-900">ติ๊กกลุ่มที่จะลบออกจากรายชื่อ แล้วกดลบ (ไม่ได้ออกจากกลุ่มใน Facebook)</p>
      )}

      {groups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-[44px] items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={allVisibleTicked} onChange={toggleVisible} disabled={disabled || removing || !visible.length} className={`h-4 w-4 ${deleting ? 'accent-red-600' : ''}`} />
            {filter.trim() ? 'เลือกทั้งหมดที่ค้นเจอ' : 'เลือกทั้งหมด'}
            <span className="font-normal text-slate-500">
              {deleting ? `(จะลบ ${tickedCount} กลุ่ม)` : `(โพส ${tickedCount}/${groups.length})`}
            </span>
          </label>
          {!deleting && (
            <button type="button" onClick={startDeleting} disabled={disabled} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600">
              <Trash2 size={16} aria-hidden="true" />เลือกกลุ่มที่จะลบ
            </button>
          )}
        </div>
      )}

      {groups.length === 0 && <p className="rounded-lg border border-slate-200 p-3 text-sm text-slate-500">ยังไม่มีกลุ่มของคุณ ดึงจาก Facebook หรือเพิ่มลิงก์กลุ่มด้านล่าง</p>}
      {groups.length > 0 && !visible.length && <p className="rounded-lg border border-slate-200 p-3 text-sm text-slate-500">ไม่พบกลุ่มที่ชื่อตรงกับคำค้น</p>}
      {visible.length > 0 && (
        <VirtualList
          items={visible}
          rowHeight={ROW_HEIGHT}
          label={deleting ? 'เลือกกลุ่มที่จะลบ' : 'กลุ่มของฉัน'}
          renderRow={group => {
            const ticked = ticks.has(group.id)
            const postedToday = daysSince(group.lastPostedAt) === 0
            return (
              <div className={`flex h-full items-center gap-2 border-b border-slate-100 px-3 ${deleting && ticked ? 'bg-red-50' : 'bg-white'}`}>
                <label className="flex h-full min-w-0 flex-1 items-center gap-2 text-sm">
                  <input type="checkbox" checked={ticked} onChange={() => toggle(group.id)} disabled={disabled || removing} className={`h-4 w-4 shrink-0 ${deleting ? 'accent-red-600' : ''}`} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-900">{group.name}</span>
                    <span className={`block text-xs ${postedToday ? 'text-amber-700' : 'text-slate-500'}`}>{lastPostedText(group)}</span>
                  </span>
                </label>
                <a href={group.url} target="_blank" rel="noreferrer" aria-label={`เปิดกลุ่ม ${group.name}`} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              </div>
            )
          }}
        />
      )}

      {deleting && (
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <button type="button" onClick={removeMarked} disabled={removing} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800">
                <Trash2 size={16} aria-hidden="true" />{removing ? 'กำลังลบ…' : `ยืนยันลบ ${markedGroups.length} กลุ่ม`}
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={removing} className="min-h-[44px] rounded-lg px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ไม่ลบ</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setConfirming(true)} disabled={!markedGroups.length} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600">
                <Trash2 size={16} aria-hidden="true" />ลบ {markedGroups.length} กลุ่ม
              </button>
              <button type="button" onClick={stopDeleting} className="min-h-[44px] rounded-lg px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ยกเลิก</button>
            </>
          )}
        </div>
      )}
      <p aria-live="polite" className="text-xs text-slate-700">{notice}</p>

      {!deleting && <AddGroupForm onAdd={onAdd} disabled={disabled} />}
    </div>
  )
}
