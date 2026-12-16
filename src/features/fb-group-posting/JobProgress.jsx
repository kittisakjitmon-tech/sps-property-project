import { Loader2, Square } from 'lucide-react'

const STATUS = {
  queued: { label: 'รอคิว', tone: 'bg-slate-100 text-slate-700' },
  opening: { label: 'กำลังเปิดหน้า…', tone: 'bg-blue-50 text-blue-800' },
  filling: { label: 'กำลังกรอกโพส…', tone: 'bg-blue-50 text-blue-800' },
  waiting_user: { label: 'รอคุณกด "โพสต์"', tone: 'bg-amber-50 text-amber-800' },
  posted: { label: 'โพสแล้ว', tone: 'bg-emerald-50 text-emerald-800' },
  skipped: { label: 'ข้าม', tone: 'bg-slate-100 text-slate-600' },
  failed: { label: 'ไม่สำเร็จ', tone: 'bg-red-50 text-red-800' },
  cancelled: { label: 'ยกเลิก', tone: 'bg-slate-100 text-slate-500' },
}

const time = ms => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// Live status of the job the extension is running (or ran last).
export default function JobProgress({ job, active, onCancel, cancelling }) {
  if (!job) return null
  const posted = job.items.filter(item => item.status === 'posted').length
  const houses = [...new Set(job.items.map(item => item.propertyCode || job.meta?.propertyCode).filter(Boolean))]
  return (
    <section aria-labelledby="job-progress" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="job-progress" className="font-semibold text-slate-900">
          {active ? 'กำลังโพส' : 'งานล่าสุด'} · โพสแล้ว {posted}/{job.items.length}
          {houses.length > 0 && <span className="ml-1 font-normal text-slate-500">({houses.join(', ')})</span>}
        </h2>
        {active && (
          <button type="button" onClick={onCancel} disabled={cancelling} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-800">
            <Square size={14} aria-hidden="true" />{cancelling ? 'กำลังหยุด…' : 'หยุดทั้งหมด'}
          </button>
        )}
      </div>
      {job.state === 'blocked' && (
        <div role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">หยุดโพสทั้งรอบ เพราะ Facebook จำกัดบัญชีนี้</p>
          <p>{job.blockedReason}</p>
          <p>เปิด Facebook ดูว่ามีให้ยืนยันตัวตนหรือข้อความเตือนไหม ทำตามที่ Facebook บอก แล้วพักการโพสอย่างน้อย 24 ชั่วโมง ถ้าฝืนโพสต่อ บัญชีจะโดนจำกัดนานขึ้น</p>
        </div>
      )}
      {job.state === 'waiting' && job.nextAt && (
        <p className="flex items-center gap-2 text-sm text-slate-600" aria-live="polite">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />เว้นระยะกันสแปม โพสถัดไปเริ่มราว {time(job.nextAt)}
        </p>
      )}
      <ol className="divide-y divide-slate-100" aria-live="polite">
        {job.items.map((item, index) => {
          const status = STATUS[item.status] || { label: item.status, tone: 'bg-slate-100' }
          return (
            <li key={`${item.url || item.groupUrl}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0 truncate">
                {index + 1}. {item.groupName}
                {(item.propertyCode || job.meta?.propertyCode) && <span className="text-slate-500"> ← {item.propertyCode || job.meta.propertyCode}</span>}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
              {item.error && <span className="w-full text-xs text-red-700">{item.error}</span>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
