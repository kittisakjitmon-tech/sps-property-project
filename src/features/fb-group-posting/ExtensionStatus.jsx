import { Link } from 'react-router-dom'
import { BookOpen, CheckCircle2, Loader2, PlugZap } from 'lucide-react'

const GUIDE_PATH = '/sps-internal-admin/fb-group-posting/guide'

// Shows whether the Chrome extension is installed, with a way to set it up when it is not.
export default function ExtensionStatus({ checked, installed, version }) {
  if (!checked && !installed) {
    return <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" aria-hidden="true" />กำลังตรวจหา Extension…</p>
  }
  if (installed) {
    return <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 size={18} aria-hidden="true" />เชื่อมต่อ Extension แล้ว (v{version}) จะโพสด้วยบัญชี Facebook ที่ล็อกอินอยู่ใน Chrome นี้</p>
  }
  return (
    <section aria-labelledby="ext-setup" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div>
        <h2 id="ext-setup" className="flex items-center gap-2 font-semibold"><PlugZap size={18} aria-hidden="true" />ยังไม่พบ Extension &quot;SPS โพสกลุ่ม Facebook&quot;</h2>
        <p>ต้องติดตั้งใน Chrome นี้ก่อนจึงจะโพสลงกลุ่มได้ ถ้าติดตั้งแล้วให้รีเฟรชหน้านี้</p>
      </div>
      <Link to={GUIDE_PATH} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-900 px-4 font-medium text-white hover:bg-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900">
        <BookOpen size={16} aria-hidden="true" />ดาวน์โหลดและวิธีติดตั้ง
      </Link>
    </section>
  )
}
