import { useId } from 'react'
import { CHANNELS, isPageUrl } from '../../../extensions/fb-group-poster/job.js'

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200'

const HINTS = {
  fb_group: 'เลือกกลุ่มจากรายชื่อด้านล่าง',
  fb_page: 'สลับ Facebook ใน Chrome เป็นโปรไฟล์ของเพจก่อนเริ่มโพส',
  instagram: 'ล็อกอิน Instagram ใน Chrome นี้ไว้ก่อน โพสได้เฉพาะบ้านที่มีรูป',
  tiktok: 'ล็อกอิน TikTok ใน Chrome นี้ไว้ก่อน โพสเป็นแบบรูปภาพ (สไลด์) เฉพาะบ้านที่มีรูป',
}

/** Checkboxes for where to post, plus the Page link when "เพจ Facebook" is on. */
export default function ChannelPicker({ selected, onToggle, page, onPageChange, disabled }) {
  const id = useId()
  const pageError = page.url && !isPageUrl(page.url) ? 'ลิงก์ต้องเป็นหน้าเพจ เช่น https://www.facebook.com/ชื่อเพจ' : ''
  return (
    <fieldset className="space-y-1" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-slate-800">โพสไปที่</legend>
      {Object.entries(CHANNELS).map(([key, channel]) => (
        <div key={key}>
          <label className="flex min-h-[44px] items-start gap-2 text-sm">
            <input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} className="mt-1 h-4 w-4" />
            <span><span className="font-medium">{channel.label}</span><span className="block text-xs text-slate-500">{HINTS[key]}</span></span>
          </label>
          {key === 'fb_page' && selected.has('fb_page') && (
            <div className="ml-6 grid gap-2 pb-2 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-page-name`} className="mb-1 block text-xs font-medium text-slate-700">ชื่อเพจ</label>
                <input id={`${id}-page-name`} value={page.name} onChange={e => onPageChange({ ...page, name: e.target.value })} placeholder="SPS Property" autoComplete="off" className={input} />
              </div>
              <div>
                <label htmlFor={`${id}-page-url`} className="mb-1 block text-xs font-medium text-slate-700">ลิงก์เพจ</label>
                <input id={`${id}-page-url`} type="url" inputMode="url" value={page.url} onChange={e => onPageChange({ ...page, url: e.target.value.trim() })} placeholder="https://www.facebook.com/…" autoComplete="off" spellCheck={false} aria-invalid={Boolean(pageError)} aria-describedby={pageError ? `${id}-page-error` : undefined} className={input} />
              </div>
              {pageError && <p id={`${id}-page-error`} className="text-xs text-red-700 sm:col-span-2">{pageError}</p>}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  )
}
