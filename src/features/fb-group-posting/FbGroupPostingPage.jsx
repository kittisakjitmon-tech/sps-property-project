import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Check, Send, Users } from 'lucide-react'
import PropertyPicker from '../../admin/messenger/PropertyPicker'
import { toPropertyOption } from '../../admin/messenger/propertySearch'
import { getPropertyPath } from '../../lib/propertySlug'
import ExtensionStatus from './ExtensionStatus'
import GroupList from './GroupList'
import JobProgress from './JobProgress'
import { buildPostText, textForGroup } from './groupPostText'
import { useExtensionBridge } from './useExtensionBridge'
import { useAvailableProperties, useFbGroups } from './useFbGroups'

const SITE_URL = 'https://spspropertysolution.com'
const MAX_IMAGES = 10
const SAFE_GROUPS_PER_RUN = 15
const card = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4'

// /properties/<slug> has Open Graph tags (dynamicMeta), so Facebook shows a preview card.
const propertyLink = property => (property ? `${SITE_URL}${getPropertyPath(property)}` : '')
const imageUrl = image => (typeof image === 'string' ? image : image?.url || '')

function propertyImages(property) {
  if (!property) return []
  const all = [property.coverImageUrl, ...(property.images || []).map(imageUrl)].filter(Boolean)
  return [...new Set(all)]
}

function Step({ n, title, children }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={card}>
      <h2 id={id} className="font-semibold text-slate-900"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-900 text-xs text-white">{n}</span>{title}</h2>
      {children}
    </section>
  )
}

export default function FbGroupPostingPage() {
  const ids = useId()
  const { properties } = useAvailableProperties()
  const { groups, error: groupsError, addGroup, removeGroup, recordJob } = useFbGroups()
  const bridge = useExtensionBridge({ onProgress: recordJob })

  const [query, setQuery] = useState('')
  const [propertyCode, setPropertyCode] = useState('')
  const [text, setText] = useState('')
  const [includeLink, setIncludeLink] = useState(true)
  const [vary, setVary] = useState(true)
  const [images, setImages] = useState([])
  const [selectedGroups, setSelectedGroups] = useState(() => new Set())
  const [mode, setMode] = useState('review')
  const [delayMinMin, setDelayMinMin] = useState(3)
  const [delayMaxMin, setDelayMaxMin] = useState(8)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const options = useMemo(() => properties.map(toPropertyOption), [properties])
  const property = properties.find(p => p.displayId === propertyCode) || null
  const allImages = propertyImages(property)
  const chosenGroups = groups.filter(group => selectedGroups.has(group.id))

  function pickProperty(code) {
    const next = properties.find(p => p.displayId === code)
    setPropertyCode(code)
    setQuery(code)
    setText(buildPostText(next, { link: includeLink ? propertyLink(next) : '' }))
    setImages(propertyImages(next).slice(0, MAX_IMAGES))
  }

  function toggleLink(checked) {
    setIncludeLink(checked)
    if (property) setText(buildPostText(property, { link: checked ? propertyLink(property) : '' }))
  }

  function toggleImage(url) {
    setImages(prev => (prev.includes(url) ? prev.filter(u => u !== url) : prev.length >= MAX_IMAGES ? prev : [...prev, url]))
  }

  function toggleGroup(id) {
    setSelectedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function start() {
    setError('')
    if (!property) return setError('เลือกบ้านที่จะโพสก่อน')
    if (!text.trim()) return setError('ข้อความโพสว่าง')
    if (!chosenGroups.length) return setError('เลือกกลุ่มอย่างน้อย 1 กลุ่ม')
    setBusy(true)
    try {
      await bridge.start({
        jobId: `${property.displayId}-${Date.now()}`,
        mode,
        delayMinSec: Math.round(delayMinMin * 60),
        delayMaxSec: Math.round(delayMaxMin * 60),
        images,
        meta: { propertyId: property.id, propertyCode: property.displayId },
        items: chosenGroups.map((group, index) => ({
          groupId: group.id,
          groupName: group.name,
          groupUrl: group.url,
          text: textForGroup(text.trim(), index, vary),
        })),
      })
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    setBusy(true)
    try {
      await bridge.cancel()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const locked = bridge.active || busy

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Users size={22} aria-hidden="true" />โพสลงกลุ่ม Facebook</h1>
          <p className="text-sm text-slate-600">ส่งประกาศบ้านไปโพสในกลุ่ม ผ่าน Chrome ที่ล็อกอิน Facebook อยู่ ทีละกลุ่ม และเว้นระยะระหว่างกลุ่มเพื่อไม่ให้ Facebook มองว่าเป็นสแปม</p>
        </div>
        <Link to="guide" className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
          <BookOpen size={16} aria-hidden="true" />วิธีติดตั้งและใช้งาน
        </Link>
      </header>

      <ExtensionStatus checked={bridge.checked} installed={bridge.installed} version={bridge.version} />
      <JobProgress job={bridge.job} active={bridge.active} onCancel={cancel} cancelling={busy && bridge.active} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Step n={1} title="เลือกบ้าน">
            <PropertyPicker options={options} value={query} onChange={setQuery} onPick={pickProperty} disabled={locked} />
            {property && <p className="text-sm text-slate-700">{property.displayId} · {property.title}</p>}
          </Step>

          <Step n={2} title={`รูป (${images.length}/${MAX_IMAGES})`}>
            {!property && <p className="text-sm text-slate-500">เลือกบ้านก่อน</p>}
            {property && !allImages.length && <p className="text-sm text-slate-500">ประกาศนี้ไม่มีรูป จะโพสเฉพาะข้อความ</p>}
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {allImages.map((url, index) => {
                const on = images.includes(url)
                return (
                  <li key={url}>
                    <button type="button" onClick={() => toggleImage(url)} disabled={locked} aria-pressed={on} aria-label={`รูปที่ ${index + 1}${on ? ' (เลือกแล้ว)' : ''}`} className={`relative block aspect-square w-full overflow-hidden rounded-lg ring-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${on ? 'ring-blue-700' : 'opacity-50 ring-transparent'}`}>
                      <img src={url} alt="" width={120} height={120} loading="lazy" className="h-full w-full object-cover" />
                      {on && <span className="absolute right-1 top-1 rounded-full bg-blue-700 p-0.5 text-white"><Check size={12} aria-hidden="true" /></span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </Step>

          <Step n={3} title="ข้อความ">
            <label htmlFor={`${ids}-text`} className="sr-only">ข้อความโพส</label>
            <textarea id={`${ids}-text`} value={text} onChange={e => setText(e.target.value)} disabled={locked} rows={12} className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" placeholder="เลือกบ้านแล้วระบบจะร่างข้อความให้…" />
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={includeLink} onChange={e => toggleLink(e.target.checked)} disabled={locked} className="h-4 w-4" />
              ใส่ลิงก์ประกาศบนเว็บ (ร่างข้อความใหม่)
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={vary} onChange={e => setVary(e.target.checked)} disabled={locked} className="h-4 w-4" />
              สลับประโยคเปิดแต่ละกลุ่ม ไม่ให้ข้อความซ้ำกันทุกกลุ่ม
            </label>
          </Step>
        </div>

        <div className="space-y-4">
          <Step n={4} title="กลุ่มที่จะโพส">
            {groupsError && <p role="alert" className="text-sm text-red-700">{groupsError}</p>}
            <GroupList
              groups={groups}
              selected={selectedGroups}
              onToggle={toggleGroup}
              onToggleAll={all => setSelectedGroups(new Set(all ? groups.map(g => g.id) : []))}
              onAdd={addGroup}
              onRemove={removeGroup}
              disabled={locked}
            />
            {chosenGroups.length > SAFE_GROUPS_PER_RUN && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">เลือก {chosenGroups.length} กลุ่ม มากกว่า {SAFE_GROUPS_PER_RUN} กลุ่มต่อรอบเสี่ยงโดน Facebook จำกัดการโพส แนะนำแบ่งโพสหลายวัน</p>
            )}
          </Step>

          <Step n={5} title="วิธีโพส">
            <fieldset className="space-y-1" disabled={locked}>
              <legend className="sr-only">โหมดการโพส</legend>
              <label className="flex min-h-[44px] items-start gap-2 text-sm">
                <input type="radio" name={`${ids}-mode`} value="review" checked={mode === 'review'} onChange={() => setMode('review')} className="mt-1 h-4 w-4" />
                <span><span className="font-medium">กึ่งออโต้ (แนะนำ)</span><span className="block text-xs text-slate-500">กรอกข้อความและรูปให้ คุณตรวจแล้วกด &quot;โพสต์&quot; เอง</span></span>
              </label>
              <label className="flex min-h-[44px] items-start gap-2 text-sm">
                <input type="radio" name={`${ids}-mode`} value="auto" checked={mode === 'auto'} onChange={() => setMode('auto')} className="mt-1 h-4 w-4" />
                <span><span className="font-medium">ออโต้</span><span className="block text-xs text-slate-500">กด &quot;โพสต์&quot; ให้เองแล้วปิดแท็บ เสี่ยงโดน Facebook จำกัดบัญชีมากกว่า</span></span>
              </label>
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={`${ids}-dmin`} className="mb-1 block text-xs font-medium text-slate-700">เว้นระยะอย่างน้อย (นาที)</label>
                <input id={`${ids}-dmin`} type="number" min={0.5} max={60} step={0.5} value={delayMinMin} onChange={e => setDelayMinMin(Number(e.target.value))} disabled={locked} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
              </div>
              <div>
                <label htmlFor={`${ids}-dmax`} className="mb-1 block text-xs font-medium text-slate-700">สูงสุด (นาที)</label>
                <input id={`${ids}-dmax`} type="number" min={0.5} max={60} step={0.5} value={delayMaxMin} onChange={e => setDelayMaxMin(Number(e.target.value))} disabled={locked} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200" />
              </div>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="button" onClick={start} disabled={locked || !bridge.installed} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
              <Send size={16} aria-hidden="true" />
              {busy && !bridge.active ? 'กำลังส่งงาน…' : bridge.active ? 'มีงานโพสกำลังทำอยู่' : chosenGroups.length ? `เริ่มโพส ${chosenGroups.length} กลุ่ม` : 'เริ่มโพส'}
            </button>
          </Step>
        </div>
      </div>
    </div>
  )
}
