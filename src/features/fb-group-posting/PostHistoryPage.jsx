import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Loader2, MessageCircle, RefreshCw, ThumbsUp } from 'lucide-react'
import { isOlderVersion, newComments, summarizeByHouse } from './groupPostText'
import { useExtensionBridge } from './useExtensionBridge'
import { EXTENSION_VERSION } from './useExtensionDownload'
import { usePostHistory } from './useFbGroups'

const PAGE_SIZE = 50
const TRACK_DAYS = 7
const card = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4'
const linkClass = 'inline-flex min-h-[44px] items-center gap-1 text-blue-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700'

const RESULT = {
  posted: { label: 'ส่งโพสแล้ว', tone: 'bg-emerald-50 text-emerald-800' },
  skipped: { label: 'ข้าม', tone: 'bg-slate-100 text-slate-600' },
  failed: { label: 'ไม่สำเร็จ', tone: 'bg-red-50 text-red-800' },
}
const TRACK = {
  published: { label: 'เผยแพร่แล้ว', tone: 'bg-emerald-50 text-emerald-800' },
  pending: { label: 'รอแอดมินกลุ่มอนุมัติ', tone: 'bg-amber-50 text-amber-800' },
  not_found: { label: 'ไม่พบโพส (ถูกปฏิเสธหรือลบ?)', tone: 'bg-red-50 text-red-800' },
  error: { label: 'ตรวจไม่สำเร็จ', tone: 'bg-slate-100 text-slate-600' },
}
const FILTERS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'new_comments', label: 'มีคอมเมนต์ใหม่' },
  { value: 'published', label: 'เผยแพร่แล้ว' },
  { value: 'pending', label: 'รออนุมัติ' },
  { value: 'not_found', label: 'ไม่พบโพส' },
  { value: 'failed', label: 'ส่งไม่สำเร็จ/ข้าม' },
]

const millis = ts => (ts?.seconds ?? ts?._seconds ?? 0) * 1000
const when = ts => (millis(ts) ? new Date(millis(ts)).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '')

function matchesFilter(row, filter) {
  if (filter === 'all') return true
  if (filter === 'new_comments') return newComments(row) > 0
  if (filter === 'failed') return row.status !== 'posted'
  return row.status === 'posted' && row.track?.status === filter
}

function Badge({ tone, children }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{children}</span>
}

function HistoryRow({ row, onSeen }) {
  const result = RESULT[row.status] || { label: row.status, tone: 'bg-slate-100' }
  const track = row.track && TRACK[row.track.status]
  const unread = newComments(row)
  const comments = row.track?.recentComments || []
  return (
    <li className="space-y-1 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-900">{row.propertyCode || '—'}</span>
        <span className="text-slate-400" aria-hidden="true">→</span>
        <span className="min-w-0 flex-1 truncate text-slate-800">{row.groupName}</span>
        <Badge tone={result.tone}>{result.label}</Badge>
        {row.status === 'posted' && track && <Badge tone={track.tone}>{track.label}</Badge>}
        {unread > 0 && <Badge tone="bg-blue-600 text-white">คอมเมนต์ใหม่ {unread}</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>{when(row.finishedAt)}</span>
        {row.track?.reactions != null && <span className="inline-flex items-center gap-1"><ThumbsUp size={12} aria-hidden="true" />{row.track.reactions}<span className="sr-only">รีแอค</span></span>}
        {row.track?.comments != null && <span className="inline-flex items-center gap-1"><MessageCircle size={12} aria-hidden="true" />{row.track.comments}<span className="sr-only">คอมเมนต์</span></span>}
        {row.track?.shares != null && <span>แชร์ {row.track.shares}</span>}
        {row.track?.checkedAt && <span>ตรวจล่าสุด {when(row.track.checkedAt)}</span>}
        {row.error && <span className="text-red-700">{row.error}</span>}
        {row.track?.postUrl ? (
          <a href={row.track.postUrl} target="_blank" rel="noreferrer" className={linkClass}>เปิดโพส<ExternalLink size={12} aria-hidden="true" /></a>
        ) : row.groupUrl && row.status === 'posted' ? (
          // Not found by tracking yet: the group's own list of this person's posts (or the ones waiting for approval).
          <a href={`${row.groupUrl.replace(/\/$/, '')}/${row.track?.status === 'pending' ? 'my_pending_content' : 'my_posted_content'}`} target="_blank" rel="noreferrer" className={linkClass}>
            {row.track?.status === 'pending' ? 'ดูโพสที่รออนุมัติ' : 'หาโพสในกลุ่ม'}<ExternalLink size={12} aria-hidden="true" />
          </a>
        ) : row.groupUrl ? (
          <a href={row.groupUrl} target="_blank" rel="noreferrer" className={linkClass}>เปิดกลุ่ม<ExternalLink size={12} aria-hidden="true" /></a>
        ) : null}
      </div>
      {comments.length > 0 && (
        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-xs font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ดูคอมเมนต์ล่าสุด ({comments.length})</summary>
          <ul className="space-y-1 rounded-lg bg-slate-50 p-2 text-xs">
            {comments.map((c, i) => <li key={i}><span className="font-medium text-slate-900">{c.author}</span>: {c.text}</li>)}
          </ul>
          {unread > 0 && (
            <button type="button" onClick={() => onSeen(row)} className="mt-1 min-h-[44px] rounded-lg px-3 text-xs text-blue-900 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">ตอบแล้ว / อ่านแล้ว</button>
          )}
        </details>
      )}
    </li>
  )
}

export default function PostHistoryPage() {
  const ids = useId()
  const { history, loading, error, saveTrackResults, markCommentsSeen } = usePostHistory()
  const bridge = useExtensionBridge({ onTrackResults: saveTrackResults })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [shown, setShown] = useState(PAGE_SIZE)
  const [since] = useState(() => Date.now() - TRACK_DAYS * 86400000)

  const summary = useMemo(() => summarizeByHouse(history), [history])
  const visible = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return history.filter(row => matchesFilter(row, filter)
      && words.every(w => `${row.propertyCode} ${row.groupName}`.toLowerCase().includes(w)))
  }, [history, search, filter])
  const recentPosts = history
    // Only group posts can be checked (approval, reactions, comments) by the extension.
    .filter(row => row.status === 'posted' && row.groupUrl && row.propertyCode && millis(row.finishedAt) >= since)
    .map(row => ({ key: row.id, groupUrl: row.groupUrl, code: row.propertyCode, postedAt: millis(row.finishedAt) }))
  const unreadTotal = history.reduce((n, row) => n + newComments(row), 0)
  const needsUpdate = bridge.installed && isOlderVersion(bridge.version, EXTENSION_VERSION)
  const canTrack = bridge.installed && !needsUpdate && !bridge.active && !bridge.tracking.running && !bridge.scan.running

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <Link to=".." relative="path" className="inline-flex min-h-[44px] items-center gap-1 text-sm text-blue-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
        <ArrowLeft size={16} aria-hidden="true" />กลับไปหน้าโพสลงกลุ่ม
      </Link>
      <header>
        <h1 className="text-xl font-bold text-slate-900">ประวัติและติดตามโพสในกลุ่ม</h1>
        <p className="text-sm text-slate-600">โพสที่คุณส่งเอง (แต่ละคนเห็นเฉพาะของตัวเอง) ดูว่าบ้านไหนลงกลุ่มไหนแล้ว โพสผ่านการอนุมัติหรือยัง และมีคนคอมเมนต์อะไรบ้าง</p>
      </header>

      <section aria-labelledby={`${ids}-track`} className={card}>
        <h2 id={`${ids}-track`} className="font-semibold text-slate-900">ตรวจสถานะโพส</h2>
        <p className="text-sm text-slate-600">
          Extension จะเปิดหน้าต่าง Facebook แยก แล้วตรวจโพสจาก {TRACK_DAYS} วันล่าสุด ({recentPosts.length} โพส) ทีละกลุ่ม ใช้เวลาประมาณ {Math.max(1, Math.ceil(recentPosts.length * 12 / 60))} นาที ระหว่างนั้นอย่าปิดหน้าต่างนั้น
        </p>
        {!bridge.installed && bridge.checked && <p className="text-sm text-amber-800">ต้องติดตั้ง Extension ก่อน <Link to="../guide" relative="path" className="underline">ดูวิธีติดตั้ง</Link></p>}
        {needsUpdate && <p className="text-sm text-amber-800">ต้องอัปเดต Extension เป็น v{EXTENSION_VERSION} ก่อน <Link to="../guide" relative="path" className="underline">ดูวิธีอัปเดต</Link></p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => bridge.track(recentPosts, { runNow: true, daily: bridge.tracking.daily })} disabled={!canTrack || !recentPosts.length} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
            {bridge.tracking.running ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
            {bridge.tracking.running ? `กำลังตรวจ… ${bridge.tracking.done}/${bridge.tracking.total}` : 'อัปเดตสถานะโพสตอนนี้'}
          </button>
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={bridge.tracking.daily} onChange={e => bridge.track(recentPosts, { runNow: false, daily: e.target.checked })} disabled={!bridge.installed || needsUpdate} className="h-4 w-4" />
            ตรวจอัตโนมัติวันละครั้ง (เมื่อ Chrome เปิดอยู่)
          </label>
        </div>
        {bridge.tracking.error && <p role="alert" className="text-sm text-red-700">{bridge.tracking.error}</p>}
      </section>

      {summary.length > 0 && (
        <section aria-labelledby={`${ids}-sum`} className={card}>
          <h2 id={`${ids}-sum`} className="font-semibold text-slate-900">สรุปรายบ้าน</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr><th className="py-2 font-medium">บ้าน</th><th className="font-medium">ส่งโพส</th><th className="font-medium">จำนวนกลุ่ม</th><th className="font-medium">เผยแพร่</th><th className="font-medium">รออนุมัติ</th><th className="font-medium">รีแอค</th><th className="font-medium">คอมเมนต์</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.map(s => (
                  <tr key={s.code}>
                    <td className="py-2"><button type="button" onClick={() => { setSearch(s.code); setFilter('all') }} className="min-h-[44px] font-medium text-blue-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{s.code}</button></td>
                    <td className="tabular-nums">{s.posted}</td><td className="tabular-nums">{s.groups}</td><td className="tabular-nums">{s.published}</td><td className="tabular-nums">{s.pending}</td><td className="tabular-nums">{s.reactions}</td><td className="tabular-nums">{s.comments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby={`${ids}-list`} className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${ids}-list`} className="font-semibold text-slate-900">ประวัติการโพส {unreadTotal > 0 && <Badge tone="bg-blue-600 text-white">คอมเมนต์ใหม่ {unreadTotal}</Badge>}</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <div>
            <label htmlFor={`${ids}-search`} className="sr-only">ค้นหาด้วยรหัสบ้านหรือชื่อกลุ่ม</label>
            <input id={`${ids}-search`} type="search" value={search} onChange={e => { setSearch(e.target.value); setShown(PAGE_SIZE) }} placeholder="ค้นหารหัสบ้านหรือชื่อกลุ่ม…" autoComplete="off" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
          </div>
          <div>
            <label htmlFor={`${ids}-filter`} className="sr-only">กรองตามสถานะ</label>
            <select id={`${ids}-filter`} value={filter} onChange={e => { setFilter(e.target.value); setShown(PAGE_SIZE) }} className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200">
              {FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {loading && <p className="text-sm text-slate-500">กำลังโหลด…</p>}
        {!loading && !visible.length && <p className="text-sm text-slate-500">ไม่มีรายการ</p>}
        <ol className="divide-y divide-slate-100">
          {visible.slice(0, shown).map(row => <HistoryRow key={row.id} row={row} onSeen={markCommentsSeen} />)}
        </ol>
        {visible.length > shown && (
          <button type="button" onClick={() => setShown(n => n + PAGE_SIZE)} className="min-h-[44px] w-full rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
            แสดงเพิ่ม ({visible.length - shown} รายการ)
          </button>
        )}
      </section>
    </div>
  )
}
