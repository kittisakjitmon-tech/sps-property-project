import { useId, useMemo, useReducer, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, History, Send, Users } from 'lucide-react'
import PropertyPicker from '../../admin/messenger/PropertyPicker'
import { toPropertyOption } from '../../admin/messenger/propertySearch'
import { getPropertyPath } from '../../lib/propertySlug'
import ExtensionStatus from './ExtensionStatus'
import GroupList from './GroupList'
import HouseDraftEditor from './HouseDraftEditor'
import ImportGroups from './ImportGroups'
import JobProgress from './JobProgress'
import PlanTable from './PlanTable'
import Tabs from './Tabs'
import { MAX_HOUSES, draftsReducer, initialDrafts } from './houseDrafts'
import { assignHouses, isOlderVersion, textForGroup } from './groupPostText'
import { useExtensionBridge } from './useExtensionBridge'
import { EXTENSION_VERSION } from './useExtensionDownload'
import { useAvailableProperties, useFbGroups, usePostHistory } from './useFbGroups'

const SITE_URL = 'https://spspropertysolution.com'
const SAFE_POSTS_PER_RUN = 15
const card = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4'
const buttonLink = 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700'

// /properties/<slug> has Open Graph tags (dynamicMeta), so Facebook shows a preview card.
const propertyLink = property => (property ? `${SITE_URL}${getPropertyPath(property)}` : '')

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
  const { groups, error: groupsError, addGroup, addGroups, removeGroup, recordJob } = useFbGroups()
  const { history } = usePostHistory()
  const bridge = useExtensionBridge({ onProgress: recordJob })

  const [query, setQuery] = useState('')
  const [drafts, dispatch] = useReducer(draftsReducer, initialDrafts)
  const [includeLink, setIncludeLink] = useState(true)
  const [vary, setVary] = useState(true)
  const [selectedGroups, setSelectedGroups] = useState(() => new Set())
  const [overrides, setOverrides] = useState({})
  const [rowTexts, setRowTexts] = useState({})
  const [mode, setMode] = useState('review')
  const [delayMinMin, setDelayMinMin] = useState(3)
  const [delayMaxMin, setDelayMaxMin] = useState(8)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const options = useMemo(() => properties.map(toPropertyOption), [properties])
  const propertyByCode = useMemo(() => new Map(properties.map(p => [p.displayId, p])), [properties])
  const chosenGroups = groups.filter(group => selectedGroups.has(group.id))
  const houseCodes = drafts.houses.map(h => h.code)
  const plan = assignHouses(chosenGroups.map(g => g.id), houseCodes, history, overrides)
  const rows = drafts.houses.length ? chosenGroups.map((group, index) => {
    const house = drafts.houses.find(h => h.code === plan[group.id])
    const custom = Object.hasOwn(rowTexts, group.id)
    return {
      groupId: group.id,
      groupName: group.name,
      groupUrl: group.url,
      code: house.code,
      images: house.images,
      imageCount: house.images.length,
      text: custom ? rowTexts[group.id] : textForGroup(house.text.trim(), index, vary),
      customText: custom,
    }
  }) : []
  const needsUpdate = bridge.installed && isOlderVersion(bridge.version, EXTENSION_VERSION)
  const locked = bridge.active || busy

  function addHouse(code) {
    const property = propertyByCode.get(code)
    setQuery('')
    if (!property) return
    if (drafts.houses.length >= MAX_HOUSES) return setError(`เลือกได้ไม่เกิน ${MAX_HOUSES} บ้านต่อรอบ`)
    dispatch({ type: 'add', property, link: includeLink ? propertyLink(property) : '' })
  }

  function removeHouse(code) {
    // Rows that were showing this house's text go back to the plan's own text.
    setRowTexts(prev => Object.fromEntries(Object.entries(prev).filter(([groupId]) => plan[groupId] !== code)))
    dispatch({ type: 'remove', code })
  }

  function toggleLink(checked) {
    setIncludeLink(checked)
    dispatch({ type: 'redraft', properties, linkFor: p => (checked ? propertyLink(p) : '') })
  }

  function toggleGroup(id) {
    setSelectedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function pickHouse(groupId, code) {
    setOverrides(prev => ({ ...prev, [groupId]: code }))
    setRowTexts(prev => { const next = { ...prev }; delete next[groupId]; return next })
  }

  function autoAssign() {
    setOverrides({})
    setRowTexts({})
  }

  async function start() {
    setError('')
    if (!drafts.houses.length) return setError('เลือกบ้านที่จะโพสก่อน')
    if (!rows.length) return setError('เลือกกลุ่มอย่างน้อย 1 กลุ่ม')
    if (rows.some(row => !row.text.trim())) return setError('มีกลุ่มที่ข้อความว่าง')
    setBusy(true)
    try {
      const stamp = Date.now()
      await bridge.start({
        jobId: `${houseCodes.length === 1 ? houseCodes[0] : 'multi'}-${stamp}`,
        mode,
        delayMinSec: Math.round(delayMinMin * 60),
        delayMaxSec: Math.round(delayMaxMin * 60),
        meta: { propertyCodes: houseCodes },
        items: rows.map(row => ({
          groupId: row.groupId,
          groupName: row.groupName,
          groupUrl: row.groupUrl,
          propertyCode: row.code,
          propertyId: propertyByCode.get(row.code)?.id || '',
          images: row.images,
          text: row.text.trim(),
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

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Users size={22} aria-hidden="true" />โพสลงกลุ่ม Facebook</h1>
          <p className="text-sm text-slate-600">ส่งประกาศบ้านไปโพสในกลุ่ม ผ่าน Chrome ที่ล็อกอิน Facebook อยู่ ทีละกลุ่ม และเว้นระยะระหว่างกลุ่มเพื่อไม่ให้ Facebook มองว่าเป็นสแปม</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="history" className={buttonLink}><History size={16} aria-hidden="true" />ประวัติและติดตามโพส</Link>
          <Link to="guide" className={buttonLink}><BookOpen size={16} aria-hidden="true" />วิธีติดตั้งและใช้งาน</Link>
        </div>
      </header>

      <ExtensionStatus checked={bridge.checked} installed={bridge.installed} version={bridge.version} />
      {needsUpdate && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          Extension ใน Chrome นี้เป็น v{bridge.version} ต้องอัปเดตเป็น v{EXTENSION_VERSION} ก่อนโพส <Link to="guide#update" className="font-medium underline">ดูวิธีอัปเดต</Link>
        </p>
      )}
      <JobProgress job={bridge.job} active={bridge.active} onCancel={cancel} cancelling={busy && bridge.active} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Step n={1} title={`เลือกบ้าน (${drafts.houses.length}/${MAX_HOUSES})`}>
            <PropertyPicker options={options} value={query} onChange={setQuery} onPick={addHouse} disabled={locked} />
            <p className="text-xs text-slate-500">เลือกได้หลายบ้าน ระบบจะกระจายบ้านไปตามกลุ่ม แต่ละกลุ่มได้ 1 โพส</p>
          </Step>

          <Step n={2} title="รูปและข้อความของแต่ละบ้าน">
            {!drafts.houses.length && <p className="text-sm text-slate-500">เลือกบ้านก่อน</p>}
            {drafts.houses.length > 0 && (
              <Tabs value={drafts.active} onChange={code => dispatch({ type: 'open', code })}>
                <Tabs.List label="บ้านที่เลือก">
                  {drafts.houses.map(h => <Tabs.Tab key={h.code} value={h.code}>{h.code}</Tabs.Tab>)}
                </Tabs.List>
                {drafts.houses.map(h => (
                  <Tabs.Panel key={h.code} value={h.code}>
                    <HouseDraftEditor
                      property={propertyByCode.get(h.code)}
                      draft={h}
                      onToggleImage={url => dispatch({ type: 'toggleImage', code: h.code, url })}
                      onText={text => dispatch({ type: 'setText', code: h.code, text })}
                      onRemove={() => removeHouse(h.code)}
                      disabled={locked}
                    />
                  </Tabs.Panel>
                ))}
              </Tabs>
            )}
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={includeLink} onChange={e => toggleLink(e.target.checked)} disabled={locked} className="h-4 w-4" />
              ใส่ลิงก์ประกาศบนเว็บ (ร่างข้อความทุกบ้านใหม่)
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={vary} onChange={e => setVary(e.target.checked)} disabled={locked} className="h-4 w-4" />
              สลับประโยคเปิดแต่ละกลุ่ม ไม่ให้ข้อความซ้ำกันทุกกลุ่ม
            </label>
          </Step>
        </div>

        <div className="space-y-4">
          <Step n={3} title="กลุ่มที่จะโพส">
            {groupsError && <p role="alert" className="text-sm text-red-700">{groupsError}</p>}
            <ImportGroups
              scan={bridge.scan}
              onScan={bridge.scanGroups}
              onClose={bridge.clearScan}
              savedGroups={groups}
              onAdd={addGroups}
              disabled={locked || !bridge.installed || needsUpdate}
            />
            <GroupList
              groups={groups}
              selected={selectedGroups}
              onToggle={toggleGroup}
              onToggleAll={all => setSelectedGroups(new Set(all ? groups.map(g => g.id) : []))}
              onAdd={addGroup}
              onRemove={removeGroup}
              disabled={locked}
            />
          </Step>

          <Step n={4} title={`แผนการโพส (${rows.length} โพส)`}>
            <PlanTable
              rows={rows}
              houses={drafts.houses.map(h => ({ code: h.code, title: propertyByCode.get(h.code)?.title || '' }))}
              onPickHouse={pickHouse}
              onEditText={(groupId, text) => setRowTexts(prev => ({ ...prev, [groupId]: text }))}
              onResetText={groupId => setRowTexts(prev => { const next = { ...prev }; delete next[groupId]; return next })}
              onAutoAssign={autoAssign}
              disabled={locked}
            />
            {rows.length > SAFE_POSTS_PER_RUN && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{rows.length} โพส มากกว่า {SAFE_POSTS_PER_RUN} โพสต่อรอบเสี่ยงโดน Facebook จำกัดการโพส แนะนำแบ่งโพสหลายวัน</p>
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
            <button type="button" onClick={start} disabled={locked || !bridge.installed || needsUpdate || !rows.length} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
              <Send size={16} aria-hidden="true" />
              {busy && !bridge.active ? 'กำลังส่งงาน…' : bridge.active ? 'มีงานโพสกำลังทำอยู่' : rows.length ? `เริ่มโพส ${rows.length} โพส` : 'เริ่มโพส'}
            </button>
          </Step>
        </div>
      </div>
    </div>
  )
}
