import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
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
  { id: 'tracking', title: 'ประวัติและติดตามโพส' },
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
    q: 'ขึ้นว่า "หยุดโพสทั้งรอบ เพราะ Facebook จำกัดบัญชีนี้"',
    a: 'Facebook ขึ้นข้อความว่าบัญชีโพสไม่ได้ชั่วคราว หรือให้ยืนยันตัวตน ระบบจึงหยุดโพสที่เหลือทั้งหมดเอง เพื่อไม่ให้บัญชีโดนหนักขึ้น เปิด Facebook ทำตามที่ขึ้นเตือน แล้วพักการโพสอย่างน้อย 24 ชั่วโมง รอบถัดไปให้โพสน้อยกลุ่มลง',
  },
  {
    q: 'กลุ่มซื้อขาย (มีแต่ปุ่ม "ขายสินค้า") โพสได้ไหม',
    a: 'ได้ ระบบจะสลับไปโพสที่แท็บ "การสนทนา" ของกลุ่มให้เอง ถ้าขึ้นว่า "กลุ่มซื้อขายนี้ปิดแท็บการสนทนา" แปลว่ากลุ่มให้ลงได้แค่แบบขายสินค้า ซึ่งระบบยังไม่รองรับ ให้เอากลุ่มนั้นออกจากรายชื่อ',
  },
  {
    q: 'แนบรูปไม่สำเร็จ',
    a: 'ลองเลือกรูปน้อยลง รูปต้องมาจากประกาศในระบบเท่านั้น',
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
  {
    q: 'ดึงกลุ่มจาก Facebook ได้ไม่ครบ',
    a: 'หน้า "กลุ่มของคุณ" ของเฟสบุคโหลดรายชื่อทีละส่วน ถ้าเน็ตช้าอาจได้ไม่ครบ กดดึงใหม่อีกครั้งได้ กลุ่มที่มีในระบบแล้วจะไม่ถูกเพิ่มซ้ำ หรือเพิ่มกลุ่มที่ขาดด้วยลิงก์เอง',
  },
  {
    q: 'ตรวจสถานะแล้วขึ้น "ไม่พบโพส" ทั้งที่โพสอยู่',
    a: 'ระบบหาโพสจากรหัสบ้าน (เช่น SPS-TW-12) ในข้อความ ถ้าลบบรรทัด "รหัสทรัพย์" ออกจากข้อความก่อนโพส ระบบจะหาโพสนั้นไม่เจอ ควรเก็บรหัสบ้านไว้ในข้อความเสมอ',
  },
]

export default function ExtensionGuidePage() {
  const bridge = useExtensionBridge()
  const { download, status } = useExtensionDownload()
  const { hash } = useLocation()

  // Links such as guide#update land on that section (the router does not scroll by itself).
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])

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
        <p className="text-sm text-slate-700">Extension นี้ทำงานใน Chrome ของคุณ ใช้บัญชีที่ล็อกอินอยู่โพสประกาศบ้านจากหลังบ้านลงกลุ่ม Facebook, เพจ Facebook ของตัวเอง, Instagram และ TikTok ทีละที่ ระบบกรอกข้อความ แนบรูป และกดโพสให้เอง</p>
        <p className="text-sm text-slate-700">ที่ต้องใช้ Extension เพราะ Facebook ปิดช่องทางโพสลงกลุ่มผ่านระบบ (API) ไปตั้งแต่ปี 2024 วิธีที่เหลือคือให้เบราว์เซอร์ที่ล็อกอินอยู่โพสแทนคน</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>ใช้ได้กับ Google Chrome บนคอมพิวเตอร์เท่านั้น (ไม่รองรับมือถือ)</li>
          <li>รหัสผ่านและคุกกี้ Facebook อยู่ในเครื่องคุณ ไม่ถูกส่งไปที่เซิร์ฟเวอร์</li>
          <li>ต้องเข้าร่วมกลุ่มที่จะโพสไว้ก่อน</li>
          <li>ให้ Facebook ใน Chrome อยู่ที่<strong>โปรไฟล์ส่วนตัว</strong>ที่เข้าร่วมกลุ่มไว้ ไม่ต้องสลับเป็นเพจ ถ้าสลับเป็นเพจ ระบบจะหาช่องโพสในกลุ่มไม่เจอ เพราะเพจไม่ได้เข้าร่วมกลุ่ม</li>
          <li>โพสลงเพจ: ระบบโพสผ่าน Meta Business Suite ในนามเพจให้เอง ใส่ Page ID ครั้งแรก (ตัวเลขหลัง asset_id= ในลิงก์ของ business.facebook.com)</li>
          <li>Instagram และ TikTok: ล็อกอินบัญชีใน Chrome เดียวกัน ต้องมีรูปอย่างน้อย 1 รูป TikTok จะโพสเป็นแบบรูปภาพ (สไลด์)</li>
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
            <p>กดไอคอนจิ๊กซอว์มุมขวาบนของ Chrome แล้วกดหมุดข้าง &quot;SPS โพสกลุ่ม/เพจ Facebook, Instagram, TikTok&quot; เพื่อดูสถานะงานได้ง่าย</p>
          </Steps.Item>
          <Steps.Item n={6} title="ล็อกอิน Facebook ใน Chrome เดียวกัน แล้วรีเฟรชหน้าหลังบ้าน">
            <p>ด้านบนของหน้านี้จะเปลี่ยนเป็น &quot;ติดตั้งแล้ว&quot; ถ้ายังไม่เปลี่ยน ดูหัวข้อ &quot;แก้ปัญหา&quot;</p>
          </Steps.Item>
        </Steps>
      </Section>

      <Section id="usage">
        <Steps>
          <Steps.Item n={1} title="เพิ่มกลุ่ม (ทำครั้งแรกครั้งเดียว)">
            <p>ที่หน้า <Link to={POSTING_PATH} className="text-blue-900 underline">โพสลงกลุ่ม Facebook</Link> ขั้นที่ 4 กด <strong>&quot;ดึงกลุ่มจาก Facebook ของฉัน&quot;</strong> Extension จะเปิดหน้าต่างใหม่ รวบรวมรายชื่อกลุ่มที่บัญชีนี้เข้าร่วมไว้ แล้วปิดเอง ระบบจะแสดงและติ๊กกลุ่มที่ชื่อเกี่ยวกับบ้าน คอนโด ที่ดิน หรืออสังหาไว้ให้ ตรวจดูแล้วเอาติ๊กออกได้ ถ้าต้องการกลุ่มอื่นด้วย (เช่น กลุ่มคนในพื้นที่ที่ให้ลงขายบ้านได้) กด &quot;ทุกกลุ่ม&quot; แล้วติ๊กเพิ่ม จากนั้นกด &quot;เพิ่มกลุ่มที่เลือก&quot;</p>
            <p>ไม่ควรให้บัญชีเข้าร่วมกลุ่มใหม่ทีละมากๆ ในวันเดียว Facebook มองว่าเป็นสแปม เข้าร่วมเองวันละไม่กี่กลุ่ม แล้วค่อยกดดึงกลุ่มใหม่</p>
            <p>หรือเพิ่มทีละกลุ่มด้วยชื่อและลิงก์ เช่น <Code>https://www.facebook.com/groups/123456</Code> ก็ได้</p>
            <p>แต่ละคนมีรายชื่อกลุ่มของตัวเอง กลุ่มที่คนอื่นดึงมาจะไม่ปนกับของคุณ จะลบกลุ่มให้กด &quot;เลือกกลุ่มที่จะลบ&quot; ติ๊กกลุ่มที่ไม่ใช้แล้ว แล้วกดลบ (ลบแค่จากรายชื่อในระบบ ไม่ได้ออกจากกลุ่มใน Facebook)</p>
          </Steps.Item>
          <Steps.Item n={2} title="เลือกบ้าน (ได้หลายหลัง)">
            <p>ค้นหาด้วยรหัสหรือชื่อแล้วเลือกได้สูงสุด 10 หลัง แต่ละบ้านมีแท็บของตัวเอง ใช้เลือกรูป (สูงสุด 10 รูป) และแก้ข้อความที่ระบบร่างให้</p>
          </Steps.Item>
          <Steps.Item n={3} title="เลือกว่าจะโพสที่ไหน">
            <p>ติ๊กได้หลายช่องทาง: กลุ่ม Facebook, เพจ Facebook (ใส่ชื่อและ Page ID ครั้งแรก ระบบจำไว้ใน Chrome นี้), Instagram และ TikTok</p>
          </Steps.Item>
          <Steps.Item n={4} title="ดูแผนการโพส">
            <p>ระบบกระจายบ้านไปตามกลุ่มและช่องทางที่เลือก <strong>แต่ละที่ได้ 1 โพส</strong> โดยเลือกบ้านที่ยังไม่เคยลงกลุ่มนั้น หรือลงไปนานที่สุดก่อน และสลับบ้านไม่ให้ซ้ำกัน ในตารางแผนเปลี่ยนบ้านของแต่ละกลุ่มได้ และกด &quot;ดู/แก้ข้อความของกลุ่มนี้&quot; เพื่อแก้เฉพาะกลุ่มได้</p>
          </Steps.Item>
          <Steps.Item n={5} title="กด &quot;เริ่มโพส&quot;">
            <p>ระบบเปิดแต่ละที่ กรอกข้อความ แนบรูป กดโพสให้แล้วปิดแท็บเอง และเว้นระยะ 1 นาทีก่อนไปที่ถัดไป</p>
          </Steps.Item>
          <Steps.Item n={6} title="ระหว่างโพส">
            <p>ด้านล่างของหน้าที่เปิดมีแถบสีเข้มของ SPS ใช้กด &quot;ข้ามอันนี้&quot; หรือ &quot;หยุดทั้งหมด&quot; ระหว่างโพสระบบจะรอ 1 นาที อย่าปิด Chrome จนกว่างานจะเสร็จ</p>
          </Steps.Item>
          <Steps.Item n={7} title="ดูผล">
            <p>หน้าโพสแสดงสถานะทุกโพส เช่น &quot;บ้านมือสองชลบุรี ← SPS-TW-12 · โพสแล้ว&quot; (หรือข้าม / ไม่สำเร็จ พร้อมเหตุผล) และรายชื่อกลุ่มจะแสดงว่าโพสล่าสุดเมื่อไหร่ ด้วยบ้านหลังไหน</p>
          </Steps.Item>
        </Steps>
      </Section>

      <Section id="tracking">
        <p className="text-sm text-slate-700">กด &quot;ประวัติและติดตามโพส&quot; ที่หน้าโพสลงกลุ่ม จะเห็นทุกโพสที่คุณส่ง (แต่ละคนเห็นเฉพาะของตัวเอง): บ้านไหนลงกลุ่มไหน เมื่อไหร่ และผลเป็นอย่างไร ค้นหาด้วยรหัสบ้าน (&quot;บ้านนี้ลงกลุ่มไหนแล้วบ้าง&quot;) หรือชื่อกลุ่มได้ และมีตารางสรุปรายบ้าน การตรวจสถานะ (อนุมัติแล้ว, ไลก์, คอมเมนต์) ทำได้เฉพาะโพสในกลุ่ม ส่วนเพจ, Instagram และ TikTok ให้ดูในแอปนั้นเอง</p>
        <Steps>
          <Steps.Item n={1} title="อัปเดตสถานะโพส">
            <p>กด &quot;อัปเดตสถานะโพสตอนนี้&quot; Extension จะเปิดหน้าต่าง Facebook แยก แล้วตรวจโพสจาก 7 วันล่าสุดทีละกลุ่ม ผ่านหน้า &quot;เนื้อหาของคุณ&quot; ของแต่ละกลุ่ม อย่าปิดหน้าต่างนั้นจนกว่าจะเสร็จ</p>
          </Steps.Item>
          <Steps.Item n={2} title="อ่านผล">
            <p>แต่ละโพสจะขึ้นว่า <strong>เผยแพร่แล้ว</strong>, <strong>รอแอดมินกลุ่มอนุมัติ</strong> หรือ <strong>ไม่พบโพส</strong> (มักแปลว่าถูกปฏิเสธหรือถูกลบ) พร้อมจำนวนรีแอค คอมเมนต์ แชร์ และลิงก์เปิดโพส</p>
          </Steps.Item>
          <Steps.Item n={3} title="ตามคอมเมนต์ลูกค้า">
            <p>โพสที่มีคอมเมนต์ใหม่จะขึ้นป้ายสีน้ำเงิน กด &quot;ดูคอมเมนต์ล่าสุด&quot; แล้วกด &quot;เปิดโพส&quot; ไปตอบในเฟสบุค ตอบเสร็จกด &quot;ตอบแล้ว / อ่านแล้ว&quot; ป้ายจะหายไปจนกว่าจะมีคอมเมนต์ใหม่</p>
          </Steps.Item>
          <Steps.Item n={4} title="ตรวจอัตโนมัติวันละครั้ง (ไม่บังคับ)">
            <p>ติ๊ก &quot;ตรวจอัตโนมัติวันละครั้ง&quot; แล้ว Extension จะตรวจเองทุก 24 ชั่วโมงเมื่อ Chrome เปิดอยู่ ผลจะบันทึกเข้าระบบเมื่อเปิดหน้าประวัติครั้งถัดไป</p>
          </Steps.Item>
        </Steps>
        <p className="text-xs text-slate-500">ยอดคนเห็นโพสดูไม่ได้ เพราะเฟสบุคให้ดูเฉพาะแอดมินกลุ่ม และถ้าเฟสบุคเปลี่ยนหน้าตาเว็บ ตัวเลขบางอย่างอาจอ่านไม่ได้ชั่วคราว</p>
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
          <li>โพสไม่เกินราว <strong>10–15 กลุ่มต่อวัน</strong></li>
          <li>อย่าโพสบ้านหลังเดิมซ้ำในกลุ่มเดิมถี่ ๆ ดูได้จาก &quot;โพสล่าสุด&quot; ของแต่ละกลุ่ม</li>
          <li>เคารพกฎของแต่ละกลุ่ม</li>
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
