import { useId } from 'react'

// Which house goes to which group, Page or channel. Each row can switch house or get its own text.
export default function PlanTable({ rows, houses, onPickHouse, onEditText, onResetText, onAutoAssign, disabled }) {
  const id = useId()
  if (!rows.length) return <p className="text-sm text-slate-500">เลือกบ้านและปลายทางก่อน ระบบจะจับคู่ให้อัตโนมัติ</p>

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">ระบบเลือกบ้านที่ยังไม่เคยลงที่นั้น หรือลงไปนานที่สุดก่อน และสลับบ้านให้ไม่ซ้ำกัน เปลี่ยนบ้านของแต่ละที่ได้</p>
        <button type="button" onClick={onAutoAssign} disabled={disabled} className="min-h-[44px] rounded-lg px-3 text-sm text-blue-900 hover:bg-blue-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">จับคู่ใหม่อัตโนมัติ</button>
      </div>
      <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map((row, index) => (
          <li key={row.groupId} className="space-y-1 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{index + 1}. {row.groupName}</span>
              <label htmlFor={`${id}-${row.groupId}`} className="sr-only">บ้านที่จะโพสใน {row.groupName}</label>
              <select id={`${id}-${row.groupId}`} value={row.code} onChange={e => onPickHouse(row.groupId, e.target.value)} disabled={disabled} className="min-h-[44px] max-w-[60%] rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200">
                {houses.map(h => <option key={h.code} value={h.code}>{h.code} · {h.title}</option>)}
              </select>
            </div>
            <details>
              <summary className="flex min-h-[44px] cursor-pointer items-center text-xs text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
                ดู/แก้ข้อความของที่นี้{row.customText ? ' (แก้เฉพาะที่นี้แล้ว)' : ''} · รูป {row.imageCount} รูป
              </summary>
              <label htmlFor={`${id}-${row.groupId}-text`} className="sr-only">ข้อความสำหรับ {row.groupName}</label>
              <textarea id={`${id}-${row.groupId}-text`} value={row.text} onChange={e => onEditText(row.groupId, e.target.value)} disabled={disabled} rows={8} className="w-full rounded-lg border border-slate-300 p-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
              {row.customText && (
                <button type="button" onClick={() => onResetText(row.groupId)} disabled={disabled} className="min-h-[44px] rounded-lg px-2 text-xs text-blue-900 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ใช้ข้อความของบ้านตามเดิม</button>
              )}
            </details>
          </li>
        ))}
      </ol>
    </div>
  )
}
