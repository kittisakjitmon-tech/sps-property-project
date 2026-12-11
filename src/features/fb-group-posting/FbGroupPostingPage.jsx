import { useId, useMemo, useReducer, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, History, Send, Users } from 'lucide-react'
import { CHANNELS, INSTAGRAM_URL, PAGE_ID, TIKTOK_URL, pageComposerUrl } from '../../../extensions/fb-group-poster/job.js'
import PropertyPicker from '../../admin/messenger/PropertyPicker'
import { toPropertyOption } from '../../admin/messenger/propertySearch'
import ChannelPicker from './ChannelPicker'
import ExtensionStatus from './ExtensionStatus'
import GroupList from './GroupList'
import HouseDraftEditor from './HouseDraftEditor'
import ImportGroups from './ImportGroups'
import JobProgress from './JobProgress'
import PlanTable from './PlanTable'
import Tabs from './Tabs'
import { MAX_HOUSES, draftsReducer, initialDrafts } from './houseDrafts'
import { assignHouses, fitText, isOlderVersion, textForGroup } from './groupPostText'
import { useExtensionBridge } from './useExtensionBridge'
import { useSavedPage } from './useSavedPage'
import { EXTENSION_VERSION } from './useExtensionDownload'
import { useAvailableProperties, useFbGroups, usePostHistory } from './useFbGroups'

const SAFE_POSTS_PER_RUN = 15
// Every run posts automatically, one group per minute.
const POST_MODE = 'auto'
const DELAY_SEC = 60
const card = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4'
const buttonLink = 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700'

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
  const { properties } = useAvailableProperties()
  const { groups, error: groupsError, addGroup, addGroups, removeGroup, recordJob } = useFbGroups()
  const { history } = usePostHistory()
  const bridge = useExtensionBridge({ onProgress: recordJob })

  const [query, setQuery] = useState('')
  const [drafts, dispatch] = useReducer(draftsReducer, initialDrafts)
  const [vary, setVary] = useState(true)
  const [channels, setChannels] = useState(() => new Set(['fb_group']))
  const [page, setPage] = useSavedPage()
  const [selectedGroups, setSelectedGroups] = useState(() => new Set())
  const [overrides, setOverrides] = useState({})
  const [rowTexts, setRowTexts] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const options = useMemo(() => properties.map(toPropertyOption), [properties])
  const propertyByCode = useMemo(() => new Map(properties.map(p => [p.displayId, p])), [properties])
  // Every place a post goes: each chosen group, then the Page, Instagram and TikTok.
  // Non-group targets use the channel as their id, so history rotates houses for them too.
  const targets = [
    ...(channels.has('fb_group') ? groups.filter(group => selectedGroups.has(group.id)).map(g => ({ id: g.id, name: g.name, url: g.url, channel: 'fb_group' })) : []),
    ...(channels.has('fb_page') ? [{ id: 'fb_page', name: page.name.trim() || CHANNELS.fb_page.label, url: pageComposerUrl(page.id), channel: 'fb_page' }] : []),
    ...(channels.has('instagram') ? [{ id: 'instagram', name: CHANNELS.instagram.label, url: INSTAGRAM_URL, channel: 'instagram' }] : []),
    ...(channels.has('tiktok') ? [{ id: 'tiktok', name: CHANNELS.tiktok.label, url: TIKTOK_URL, channel: 'tiktok' }] : []),
  ]
  const houseCodes = drafts.houses.map(h => h.code)
  const plan = assignHouses(targets.map(t => t.id), houseCodes, history, overrides)
  const rows = drafts.houses.length ? targets.map((target, index) => {
    const house = drafts.houses.find(h => h.code === plan[target.id])
    const custom = Object.hasOwn(rowTexts, target.id)
    return {
      groupId: target.id,
      groupName: target.name,
      url: target.url,
      channel: target.channel,
      code: house.code,
      images: house.images,
      imageCount: house.images.length,
      text: custom ? rowTexts[target.id] : fitText(textForGroup(house.text.trim(), index, vary), CHANNELS[target.channel].maxText),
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
    dispatch({ type: 'add', property, link: '' })
  }

  function removeHouse(code) {
    // Rows that were showing this house's text go back to the plan's own text.
    setRowTexts(prev => Object.fromEntries(Object.entries(prev).filter(([groupId]) => plan[groupId] !== code)))
    dispatch({ type: 'remove', code })
  }

  function toggleChannel(key) {
    setChannels(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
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
    if (channels.has('fb_page') && !PAGE_ID.test(page.id)) return setError('ใส่ Page ID ของเพจ Facebook (ตัวเลข)')
    if (!rows.length) return setError('เลือกกลุ่มหรือช่องทางอย่างน้อย 1 ที่')
    if (rows.some(row => !row.text.trim())) return setError('มีปลายทางที่ข้อความว่าง')
    const noPhoto = rows.find(row => CHANNELS[row.channel].needsImages && !row.images.length)
    if (noPhoto) return setError(`${noPhoto.groupName} ต้องมีรูป แต่บ้าน ${noPhoto.code} ยังไม่ได้เลือกรูป`)
    const tooLong = rows.find(row => row.text.trim().length > CHANNELS[row.channel].maxText)
    if (tooLong) return setError(`ข้อความของ ${tooLong.groupName} ยาวเกิน ${CHANNELS[tooLong.channel].maxText} ตัวอักษร`)
    setBusy(true)
    try {
      const stamp = Date.now()
      await bridge.start({
        jobId: `${houseCodes.length === 1 ? houseCodes[0] : 'multi'}-${stamp}`,
        mode: POST_MODE,
        delayMinSec: DELAY_SEC,
        delayMaxSec: DELAY_SEC,
        meta: { propertyCodes: houseCodes },
        items: rows.map(row => ({
          groupId: row.groupId,
          groupName: row.groupName,
          channel: row.channel,
          url: row.url,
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
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Users size={22} aria-hidden="true" />โพสลงกลุ่ม/เพจ Facebook, Instagram, TikTok</h1>
          <p className="text-sm text-slate-600">ส่งประกาศบ้านไปโพสผ่าน Chrome ที่ล็อกอินบัญชีไว้ ทีละที่ และเว้นระยะระหว่างโพสเพื่อไม่ให้ถูกมองว่าเป็นสแปม</p>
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
            <p className="text-xs text-slate-500">เลือกได้หลายบ้าน ระบบจะกระจายบ้านไปตามปลายทาง แต่ละที่ได้ 1 โพส</p>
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
              <input type="checkbox" checked={vary} onChange={e => setVary(e.target.checked)} disabled={locked} className="h-4 w-4" />
              สลับประโยคเปิดแต่ละที่ ไม่ให้ข้อความซ้ำกันทุกโพส
            </label>
          </Step>
        </div>

        <div className="space-y-4">
          <Step n={3} title="โพสที่ไหน">
            <ChannelPicker selected={channels} onToggle={toggleChannel} page={page} onPageChange={setPage} disabled={locked} />
          </Step>

          {channels.has('fb_group') && (
            <Step n={4} title="กลุ่มที่จะโพส">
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
          )}

          <Step n={channels.has('fb_group') ? 5 : 4} title={`แผนการโพส (${rows.length} โพส)`}>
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

          <Step n={channels.has('fb_group') ? 6 : 5} title="เริ่มโพส">
            <p className="text-sm text-slate-600">โพสออโต้ทุกที่ เว้นระยะ 1 นาทีต่อโพส</p>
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
