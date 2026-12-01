import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Copy, Download, Loader2, RefreshCw } from 'lucide-react'
import { useExtensionBridge } from './useExtensionBridge'
import { EXTENSION_FOLDER, EXTENSION_VERSION, useExtensionDownload } from './useExtensionDownload'

const POSTING_PATH = '/sps-internal-admin/fb-group-posting'
const isOlder = (installed, latest) => installed.localeCompare(latest, undefined, { numeric: true }) < 0

const SECTIONS = [
  { id: 'overview', title: 'ทำอะไรได้บ้าง' },
  { id: 'download', title: 'ดาวน์โหลด' },
  { id: 'install', title: 'ติดตั้งใน Chrome' },
  { id: 'usage', title: 'วิธีโพสลงกลุ่ม' },
  { id: 'update', title: 'อัปเดตเวอร์ชันใหม่' },
  { id: 'safety', title: 'ข้อควรระวัง' },
  { id: 'faq', title: 'แก้ปัญหา' },
]

function Section({ id, children }) {
  const title = SECTIONS.find(s => s.id === id)?.title
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

function Steps({ children }) {
  return <ol className="space-y-3">{children}</ol>
}

Steps.Item = function StepItem({ n, title, children }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-900 text-sm font-semibold text-white">{n}</span>
      <div className="min-w-0 space-y-1 text-sm text-slate-700">
        <p className="font-medium text-slate-900">{title}</p>
        {children}
      </div>
    </li>
  )
}

const Code = ({ children }) => <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[13px] text-slate-800">{children}</code>

function CopyText({ text }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Code>{text}</Code>
      <button type="button" onClick={copy} aria-label={`คัดลอก ${text}`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      </button>
      <span className="sr-only" aria-live="polite">{copied ? 'คัดลอกแล้ว' : ''}</span>
    </span>
  )
}

function InstallState({ checked, installed, version }) {
  if (!checked && !installed) {
    return <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" aria-hidden="true" />กำลังตรวจว่าติดตั้งแล้วหรือยัง…</p>
  }
  if (!installed) {
    return <p className="flex items-center gap-2 text-sm text-amber-800"><AlertTriangle size={16} aria-hidden="true" />Chrome นี้ยังไม่ได้ติดตั้ง Extension</p>
  }
  if (isOlder(version, EXTENSION_VERSION)) {
    return <p className="flex items-center gap-2 text-sm text-amber-800"><RefreshCw size={16} aria-hidden="true" />ติดตั้งอยู่ v{version} มีเวอร์ชันใหม่ v{EXTENSION_VERSION} ดูหัวข้อ &quot;อัปเดตเวอร์ชันใหม่&quot;</p>
  }
  return <p className="flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 size={16} aria-hidden="true" />ติดตั้งแล้ว v{version} เป็นเวอร์ชันล่าสุด</p>
}

const FAQ = [
  {
    q: 'หน้าโพสขึ้นว่า "ยังไม่พบ Extension" ทั้งที่ติดตั้งแล้ว',
    a: 'รีเฟรชหน้าหลังบ้าน 1 ครั้ง (Extension เชื่อมกับหน้าที่เปิดหลังติดตั้งเท่านั้น) และตรวจว่าเปิดหลังบ้านใน Chrome ตัวเดียวกับที่ติดตั้ง ไม่ใช่ Safari หรือ Chrome โปรไฟล์อื่น',
  },
  {
    q: 'ขึ้นว่า "ไม่พบช่องเขียนโพส"',
    a: 'บัญชีที่ล็อกอินยังไม่ได้เข้าร่วมกลุ่ม กลุ่มปิดการโพส หรือหน้าเฟสบุคยังโหลดไม่เสร็จ ลองเปิดลิงก์กลุ่มเองแล้วดูว่ามีช่อง "เขียนอะไรสักหน่อย…" หรือไม่ ถ้ามีแต่ยังหาไม่เจอ แปลว่าเฟสบุคเปลี่ยนหน้าเว็บ ให้แจ้งผู้ดูแลระบบ',
  },
  {
    q: 'แนบรูปไม่สำเร็จ',
    a: 'ลองเลือกรูปน้อยลง หรือใช้โหมดกึ่งออโต้แล้วแนบรูปที่ขาดด้วยมือก่อนกด "โพสต์" รูปต้องมาจากประกาศในระบบเท่านั้น',
  },
  {
    q: 'ขึ้นว่า "โพสแล้ว" แต่ไม่เห็นโพสในกลุ่ม',
    a: 'กลุ่มที่ต้องให้แอดมินอนุมัติ โพสจะยังไม่แสดงจนกว่าแอดมินกลุ่มจะอนุมัติ ดูได้ที่เมนู "เนื้อหาของคุณ" ในกลุ่มนั้น',
  },
  {
    q: 'เฟสบุคแจ้งว่าโพสเร็วเกินไป หรือถูกจำกัดการโพส',
    a: 'กด "หยุดทั้งหมด" ทันที แล้วพักการโพสลงกลุ่ม 1–3 วัน รอบถัดไปให้ลดจำนวนกลุ่ม เพิ่มระยะเว้น และเปิด "สลับประโยคเปิด"',
  },
  {
    q: 'ปิดหน้าหลังบ้านไปแล้ว งานยังทำต่อไหม',
    a: 'ทำต่อ ตราบใดที่ Chrome ยังเปิดอยู่ ดูสถานะได้จากไอคอน Extension มุมขวาบน แต่ "โพสล่าสุด" ของกลุ่มจะบันทึกเมื่อเปิดหน้าโพสอีกครั้ง',
  },
]

export default function ExtensionGuidePage() {
  const bridge = useExtensionBridge()
  const { download, status } = useExtensionDownload()

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <Link to={POSTING_PATH} className="inline-flex min-h-[44px] items-center gap-1 text-sm text-blue-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
        <ArrowLeft size={16} aria-hidden="true" />กลับไปหน้าโพสลงกลุ่ม
      </Link>
      <header className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">วิธีติดตั้งและใช้งาน Extension โพสกลุ่ม Facebook</h1>
        <InstallState checked={bridge.checked} installed={bridge.installed} version={bridge.version} />
      </header>

      <nav aria-label="หัวข้อในหน้านี้" className="rounded-xl border border-slate-200 bg-white p-4">
        <ol className="grid gap-1 text-sm sm:grid-cols-2">
          {SECTIONS.map((s, i) => (
            <li key={s.id}><a href={`#${s.id}`} className="inline-flex min-h-[44px] items-center text-blue-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{i + 1}. {s.title}</a></li>
          ))}
        </ol>
      </nav>

      <Section id="overview">
        <p className="text-sm text-slate-700">Extension นี้ทำงานใน Chrome ของคุณ ใช้บัญชี Facebook ที่ล็อกอินอยู่โพสประกาศบ้านจากหลังบ้านลงกลุ่มทีละกลุ่ม ระบบกรอกข้อความและแนบรูปให้ คุณแค่ตรวจแล้วกด &quot;โพสต์&quot; (หรือให้กดเองอัตโนมัติก็ได้)</p>
        <p className="text-sm text-slate-700">ที่ต้องใช้ Extension เพราะ Facebook ปิดช่องทางโพสลงกลุ่มผ่านระบบ (API) ไปตั้งแต่ปี 2024 วิธีที่เหลือคือให้เบราว์เซอร์ที่ล็อกอินอยู่โพสแทนคน</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>ใช้ได้กับ Google Chrome บนคอมพิวเตอร์เท่านั้น (ไม่รองรับมือถือ)</li>
          <li>รหัสผ่านและคุกกี้ Facebook อยู่ในเครื่องคุณ ไม่ถูกส่งไปที่เซิร์ฟเวอร์</li>
          <li>ต้องเข้าร่วมกลุ่มที่จะโพสไว้ก่อน</li>
        </ul>
      </Section>

      <Section id="download">
        <p className="text-sm text-slate-700">ดาวน์โหลดไฟล์ Extension เวอร์ชันล่าสุด (v{EXTENSION_VERSION}) เป็นไฟล์ .zip</p>
        <button type="button" onClick={download} disabled={status === 'building'} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-900 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
          {status === 'building' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          {status === 'building' ? 'กำลังเตรียมไฟล์…' : `ดาวน์โหลด Extension v${EXTENSION_VERSION}`}
        </button>
        <p aria-live="polite" className="text-sm">
          {status === 'done' && <span className="text-emerald-800">ดาวน์โหลดแล้ว ไปต่อที่หัวข้อ &quot;ติดตั้งใน Chrome&quot;</span>}
          {status === 'error' && <span className="text-red-700">สร้างไฟล์ไม่สำเร็จ ลองรีเฟรชหน้าแล้วกดอีกครั้ง</span>}
        </p>
      </Section>

      <Section id="install">
        <Steps>
          <Steps.Item n={1} title="แตกไฟล์ zip">
            <p>ดับเบิลคลิกไฟล์ที่ดาวน์โหลดมา จะได้โฟลเดอร์ <Code>{EXTENSION_FOLDER}</Code> ย้ายไปเก็บไว้ที่ที่ไม่ลบทิ้ง เช่น โฟลเดอร์เอกสาร (ถ้าลบโฟลเดอร์นี้ Extension จะหายไปด้วย)</p>
          </Steps.Item>
          <Steps.Item n={2} title="เปิดหน้าจัดการส่วนขยายของ Chrome">
            <p>คัดลอกที่อยู่นี้ไปวางในช่อง URL ของ Chrome แล้วกด Enter</p>
            <CopyText text="chrome://extensions" />
          </Steps.Item>
          <Steps.Item n={3} title='เปิด "โหมดนักพัฒนาซอฟต์แวร์" (Developer mode)'>
            <p>สวิตช์อยู่มุมขวาบนของหน้า เปิดแล้วจะมีปุ่มใหม่ขึ้นมาแถวบน</p>
          </Steps.Item>
          <Steps.Item n={4} title='กด "โหลดส่วนขยายที่คลายการแพคแล้ว" (Load unpacked)'>
            <p>เลือกโฟลเดอร์ <Code>{EXTENSION_FOLDER}</Code> จากขั้นที่ 1 (เลือกตัวโฟลเดอร์ ไม่ใช่ไฟล์ข้างใน) จะเห็นการ์ด &quot;SPS โพสกลุ่ม Facebook&quot; ขึ้นมา</p>
          </Steps.Item>
          <Steps.Item n={5} title="ปักหมุดไอคอนไว้ (แนะนำ)">
            <p>กดไอคอนจิ๊กซอว์มุมขวาบนของ Chrome แล้วกดหมุดข้าง &quot;SPS โพสกลุ่ม Facebook&quot; เพื่อดูสถานะงานได้ง่าย</p>
          </Steps.Item>
          <Steps.Item n={6} title="ล็อกอิน Facebook ใน Chrome เดียวกัน แล้วรีเฟรชหน้าหลังบ้าน">
            <p>ด้านบนของหน้านี้จะเปลี่ยนเป็น &quot;ติดตั้งแล้ว&quot; ถ้ายังไม่เปลี่ยน ดูหัวข้อ &quot;แก้ปัญหา&quot;</p>
          </Steps.Item>
        </Steps>
      </Section>

      <Section id="usage">
        <Steps>
          <Steps.Item n={1} title="เพิ่มกลุ่ม (ทำครั้งแรกครั้งเดียว)">
            <p>ที่หน้า <Link to={POSTING_PATH} className="text-blue-900 underline">โพสลงกลุ่ม Facebook</Link> ขั้นที่ 4 ใส่ชื่อกลุ่มและลิงก์กลุ่ม เช่น <Code>https://www.facebook.com/groups/123456</Code> แล้วกด &quot;เพิ่มกลุ่ม&quot; รายชื่อนี้ใช้ร่วมกันทั้งทีม</p>
          </Steps.Item>
          <Steps.Item n={2} title="เลือกบ้านและรูป">
            <p>ค้นหาบ้านด้วยรหัสหรือชื่อ ระบบจะเลือกรูปให้สูงสุด 10 รูป กดที่รูปเพื่อเลือกหรือเอาออก</p>
          </Steps.Item>
          <Steps.Item n={3} title="ตรวจข้อความ">
            <p>ระบบร่างข้อความจากข้อมูลบ้านให้ แก้ไขได้ตามต้องการ แนะนำให้เปิด &quot;สลับประโยคเปิดแต่ละกลุ่ม&quot; ไว้ ข้อความจะได้ไม่ซ้ำกันทุกกลุ่ม</p>
          </Steps.Item>
          <Steps.Item n={4} title="เลือกกลุ่มและโหมด แล้วกด &quot;เริ่มโพส&quot;">
            <p><strong>กึ่งออโต้ (แนะนำ):</strong> ระบบเปิดกลุ่ม กรอกข้อความ แนบรูป แล้วรอคุณกด &quot;โพสต์&quot; เอง</p>
            <p><strong>ออโต้:</strong> ระบบกด &quot;โพสต์&quot; ให้แล้วปิดแท็บเอง</p>
          </Steps.Item>
          <Steps.Item n={5} title="ระหว่างโพส">
            <p>ด้านล่างหน้ากลุ่มมีแถบสีเข้มของ SPS ใช้กด &quot;โพสแล้ว ไปกลุ่มถัดไป&quot;, &quot;ข้ามกลุ่มนี้&quot; หรือ &quot;หยุดทั้งหมด&quot; ระหว่างกลุ่มระบบจะรอตามเวลาที่ตั้งไว้ อย่าปิด Chrome จนกว่างานจะเสร็จ</p>
          </Steps.Item>
          <Steps.Item n={6} title="ดูผล">
            <p>หน้าโพสแสดงสถานะทุกกลุ่ม (โพสแล้ว / ข้าม / ไม่สำเร็จ พร้อมเหตุผล) และรายชื่อกลุ่มจะแสดงว่าโพสล่าสุดเมื่อไหร่ ด้วยบ้านหลังไหน</p>
          </Steps.Item>
        </Steps>
      </Section>

      <Section id="update">
        <Steps>
          <Steps.Item n={1} title="ดาวน์โหลดไฟล์ใหม่จากหัวข้อ &quot;ดาวน์โหลด&quot;">
            <p>ถ้า Chrome นี้ติดตั้งเวอร์ชันเก่าอยู่ ด้านบนของหน้านี้จะแจ้งว่ามีเวอร์ชันใหม่</p>
          </Steps.Item>
          <Steps.Item n={2} title="แตกไฟล์ทับโฟลเดอร์เดิม">
            <p>ลบไฟล์ในโฟลเดอร์ <Code>{EXTENSION_FOLDER}</Code> เดิม แล้วใส่ไฟล์จาก zip ใหม่แทน (ให้อยู่ที่ตำแหน่งเดิม)</p>
          </Steps.Item>
          <Steps.Item n={3} title="กดรีโหลด Extension">
            <p>ที่ <Code>chrome://extensions</Code> กดปุ่มรีโหลด (↻) บนการ์ด &quot;SPS โพสกลุ่ม Facebook&quot; แล้วรีเฟรชหน้าหลังบ้าน</p>
          </Steps.Item>
        </Steps>
      </Section>

      <Section id="safety">
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
          <li>ข้อตกลงของ Facebook ไม่อนุญาตการโพสอัตโนมัติ ถ้าโพสข้อความเดิมลงหลายกลุ่มเร็ว ๆ บัญชีอาจโดนจำกัดการโพสหรือโดนตรวจสอบ</li>
          <li>โพสไม่เกินราว <strong>10–15 กลุ่มต่อวัน</strong> และเว้นระยะอย่างน้อย 3 นาทีต่อกลุ่ม</li>
          <li>ใช้โหมดกึ่งออโต้เป็นหลัก โหมดออโต้เสี่ยงกว่า</li>
          <li>อย่าโพสบ้านหลังเดิมซ้ำในกลุ่มเดิมถี่ ๆ ดูได้จาก &quot;โพสล่าสุด&quot; ของแต่ละกลุ่ม</li>
          <li>เคารพกฎของแต่ละกลุ่ม บางกลุ่มห้ามใส่ลิงก์ ให้เอาติ๊ก &quot;ใส่ลิงก์ประกาศบนเว็บ&quot; ออก</li>
        </ul>
      </Section>

      <Section id="faq">
        <div className="divide-y divide-slate-100">
          {FAQ.map(item => (
            <details key={item.q} className="group py-1">
              <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{item.q}</summary>
              <p className="pb-3 text-sm text-slate-700">{item.a}</p>
            </details>
          ))}
        </div>
      </Section>
    </div>
  )
}
