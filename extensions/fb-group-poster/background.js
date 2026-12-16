/* global chrome */
// Background worker.
// 1. Posting queue: opens one tab at a time (a Facebook group or Page, Instagram or TikTok),
//    hands that tab its text and images (messages keep their old "fb:" names),
//    and reports progress to the admin page. State lives in chrome.storage.local and the gap
//    between groups uses chrome.alarms, because Chrome can stop this worker at any time.
// 2. Reader: walks one window through Facebook pages to list the joined groups or to check
//    how earlier posts are doing (approved, reactions, comments). Short runs, kept in memory.
import { FINAL, blockJob, buildJob, buildTrackPlan, cancelJob, nextQueuedIndex, randomDelaySec } from './job.js'

const ALARM = 'sps-next-group'
const DAILY_TRACK = 'sps-daily-track'
const ADMIN_ORIGINS = new Set([
  'https://spspropertysolution.com',
  'https://www.spspropertysolution.com',
  'https://sps-property.web.app',
  'https://sps-property.firebaseapp.com',
])
const isAdminOrigin = origin => ADMIN_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function tellAdmin(message) {
  const { adminTabId = null } = await chrome.storage.local.get('adminTabId')
  if (adminTabId != null) chrome.tabs.sendMessage(adminTabId, message).catch(() => {})
}

// ── Posting queue ─────────────────────────────────────────────────────────────
// One state change at a time, even when messages arrive together.
let lock = Promise.resolve()
function withJob(change) {
  const run = lock.then(async () => {
    const { job = null } = await chrome.storage.local.get('job')
    const result = await change(job)
    if (result && 'job' in result) {
      await chrome.storage.local.set({ job: result.job })
      notify(result.job)
    }
    return result
  })
  lock = run.catch(() => {})
  return run
}

const isActive = job => job?.state === 'running' || job?.state === 'waiting'

function notify(job) {
  chrome.action.setBadgeText({ text: isActive(job) ? String(job.items.filter(i => !FINAL.has(i.status)).length) : '' })
  tellAdmin({ type: 'progress', job: publicJob(job) })
}

// What the admin page sees: no tab ids, no image lists.
function publicJob(job) {
  if (!job) return null
  return { ...job, items: job.items.map(({ tabId, images, ...item }) => { void tabId; return { ...item, imageCount: images?.length || 0 } }) }
}

async function openItem(job, index) {
  const item = job.items[index]
  const tab = await chrome.tabs.create({ url: item.url || item.groupUrl, active: true })
  const items = job.items.map((it, i) => (i === index ? { ...it, status: 'opening', tabId: tab.id } : it))
  return { ...job, items, current: index, state: 'running', nextAt: null }
}

async function advance(job) {
  if (!job || job.state === 'cancelled' || job.state === 'done') return job
  const index = nextQueuedIndex(job)
  if (index === -1) return { ...job, state: 'done', nextAt: null }
  return openItem(job, index)
}

function scheduleNext(job) {
  if (nextQueuedIndex(job) === -1) return { ...job, state: 'done', nextAt: null }
  const nextAt = Date.now() + randomDelaySec(job) * 1000
  chrome.alarms.create(ALARM, { when: nextAt })
  return { ...job, state: 'waiting', nextAt }
}

function finishItem(job, index, status, error = '') {
  const items = job.items.map((item, i) => (i === index ? { ...item, status, error, finishedAt: Date.now() } : item))
  return scheduleNext({ ...job, items })
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

async function loadImages(urls) {
  return Promise.all(urls.map(async (url, i) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`โหลดรูปที่ ${i + 1} ไม่สำเร็จ (${response.status})`)
    const type = (response.headers.get('content-type') || 'image/jpeg').split(';')[0]
    const ext = type.split('/')[1] || 'jpg'
    return { name: `sps-${i + 1}.${ext}`, type, base64: toBase64(await response.arrayBuffer()) }
  }))
}

// ── Reader (joined groups, post tracking) ─────────────────────────────────────
const reader = { running: '', aborted: false, windowId: null, tabId: null, request: null, resolve: null, reject: null }

async function visit(url, request, { focused, timeout = 60000 } = {}) {
  if (reader.aborted) throw new Error('ปิดหน้าต่างก่อนอ่านเสร็จ')
  const done = new Promise((resolve, reject) => {
    reader.resolve = resolve
    reader.reject = reject
    setTimeout(() => reject(new Error('หน้า Facebook ไม่ตอบกลับ')), timeout)
  })
  reader.request = request
  if (reader.tabId == null) {
    const win = await chrome.windows.create({ url, focused, width: 1200, height: 900 })
    reader.windowId = win.id
    reader.tabId = win.tabs[0].id
  } else {
    await chrome.tabs.update(reader.tabId, { url })
  }
  try {
    return await done
  } finally {
    reader.request = null
    reader.resolve = null
    reader.reject = null
  }
}

async function withReader(kind, run) {
  const { job } = await chrome.storage.local.get('job')
  if (isActive(job)) throw new Error('กำลังโพสอยู่ รอให้งานโพสเสร็จก่อน')
  if (reader.running) throw new Error('กำลังอ่านข้อมูลจาก Facebook อยู่')
  reader.running = kind
  reader.aborted = false
  try {
    return await run()
  } finally {
    if (reader.windowId != null) chrome.windows.remove(reader.windowId).catch(() => {})
    Object.assign(reader, { running: '', windowId: null, tabId: null })
  }
}

async function scanGroups() {
  try {
    const result = await withReader('scan', () => visit('https://www.facebook.com/groups/joins/', { what: 'joins' }, { focused: true, timeout: 180000 }))
    tellAdmin({ type: 'scanResult', ok: true, groups: result.groups || [] })
  } catch (error) {
    tellAdmin({ type: 'scanResult', ok: false, error: error.message })
  }
}

// Visits each group's "your content" pages, then the post itself when it has comments.
async function track(posts, { focused }) {
  const plan = buildTrackPlan(posts)
  if (plan.error) throw new Error(plan.error)
  const total = plan.groups.reduce((n, g) => n + g.posts.length, 0)
  const results = []
  const report = async (result) => {
    results.push({ ...result, checkedAt: Date.now() })
    await chrome.storage.local.set({ trackResults: { at: Date.now(), results } })
    tellAdmin({ type: 'trackProgress', done: results.length, total, result: results.at(-1) })
  }

  await withReader('track', async () => {
    for (const group of plan.groups) {
      if (reader.aborted) throw new Error('ปิดหน้าต่างก่อนอ่านเสร็จ')
      // Results come back per history row (key), so a house posted twice in a group gets each post.
      let published = {}
      let pending = {}
      try {
        published = (await visit(`${group.groupUrl}/my_posted_content`, { what: 'content', posts: group.posts }, { focused, timeout: 120000 })).found || {}
        const missing = group.posts.filter(p => !published[p.key])
        if (missing.length) {
          await sleep(1500 + Math.random() * 1500)
          pending = (await visit(`${group.groupUrl}/my_pending_content`, { what: 'content', posts: missing }, { focused, timeout: 120000 })).found || {}
        }
      } catch (error) {
        for (const p of group.posts) await report({ key: p.key, status: 'error', error: error.message })
        continue
      }
      for (const p of group.posts) {
        const hit = published[p.key]
        if (!hit) {
          await report({ key: p.key, status: pending[p.key] ? 'pending' : 'not_found' })
          continue
        }
        let comments = []
        if (hit.postUrl && hit.comments > 0) {
          await sleep(1500 + Math.random() * 1500)
          comments = (await visit(hit.postUrl, { what: 'post' }, { focused }).catch(() => ({}))).comments || []
        }
        await report({ key: p.key, status: 'published', postUrl: hit.postUrl || '', reactions: hit.reactions ?? null, comments: hit.comments ?? null, shares: hit.shares ?? null, recentComments: comments })
      }
      await sleep(2000 + Math.random() * 2000)
    }
  })
  return { total, results }
}

async function runTrack(posts, { focused }) {
  try {
    const { results } = await track(posts, { focused })
    tellAdmin({ type: 'trackResult', ok: true, results })
  } catch (error) {
    tellAdmin({ type: 'trackResult', ok: false, error: error.message })
  }
}

// ── Admin page ────────────────────────────────────────────────────────────────
async function handleAdmin(message, sender) {
  if (!isAdminOrigin(sender.origin)) return { ok: false, error: 'หน้านี้ไม่ได้รับอนุญาต' }
  await chrome.storage.local.set({ adminTabId: sender.tab?.id ?? null })
  const payload = message.payload || {}

  if (message.type === 'admin:status') {
    const { job = null, trackResults = null, trackDaily = false } = await chrome.storage.local.get(['job', 'trackResults', 'trackDaily'])
    return { ok: true, job: publicJob(job), reader: reader.running, trackResults, trackDaily }
  }

  if (message.type === 'admin:cancel') {
    await chrome.alarms.clear(ALARM)
    const result = await withJob(job => (job ? { job: cancelJob(job) } : null))
    return { ok: true, job: publicJob(result?.job ?? null) }
  }

  if (message.type === 'admin:start') {
    if (reader.running) return { ok: false, error: 'กำลังอ่านข้อมูลจาก Facebook อยู่ รอสักครู่แล้วลองใหม่' }
    const built = buildJob(payload)
    if (built.error) return { ok: false, error: built.error }
    const result = await withJob(async current => {
      if (isActive(current)) return { busy: true }
      await chrome.alarms.clear(ALARM)
      return { job: await advance(built.job) }
    })
    if (result.busy) return { ok: false, error: 'ยังมีงานโพสค้างอยู่ กด "หยุด" ก่อนเริ่มงานใหม่' }
    return { ok: true, job: publicJob(result.job) }
  }

  if (message.type === 'admin:scanGroups') {
    if (reader.running) return { ok: false, error: 'กำลังอ่านข้อมูลจาก Facebook อยู่' }
    scanGroups()
    return { ok: true }
  }

  if (message.type === 'admin:track') {
    // Remember the list (and the daily switch) so the daily alarm can check without the page.
    const daily = Boolean(payload.daily)
    await chrome.storage.local.set({ trackPosts: payload.posts || [], trackDaily: daily })
    if (daily) chrome.alarms.create(DAILY_TRACK, { periodInMinutes: 24 * 60, delayInMinutes: 24 * 60 })
    else chrome.alarms.clear(DAILY_TRACK)
    if (!payload.runNow) return { ok: true }
    if (reader.running) return { ok: false, error: 'กำลังอ่านข้อมูลจาก Facebook อยู่' }
    runTrack(payload.posts || [], { focused: true })
    return { ok: true }
  }
  return { ok: false, error: 'ไม่รู้จักคำสั่ง' }
}

// ── Facebook tab ──────────────────────────────────────────────────────────────
async function handleFacebook(message, sender) {
  // Sent from a group tab's status bar or from the extension popup (which has no tab).
  if (message.type === 'fb:stopAll') {
    await chrome.alarms.clear(ALARM)
    await withJob(job => (job ? { job: cancelJob(job) } : null))
    return { ok: true }
  }

  const tabId = sender.tab?.id
  if (tabId == null) return null

  if (message.type === 'fb:getTask') {
    if (tabId === reader.tabId && reader.request) return { read: reader.request }
    const result = await withJob(job => {
      const index = job?.items.findIndex(item => item.tabId === tabId && item.status === 'opening') ?? -1
      if (index === -1) return { task: null }
      const items = job.items.map((it, i) => (i === index ? { ...it, status: 'filling' } : it))
      const item = job.items[index]
      return { job: { ...job, items }, task: { index, text: item.text, mode: job.mode, channel: item.channel || 'fb_group', groupName: item.groupName, propertyCode: item.propertyCode, imageUrls: item.images } }
    })
    if (!result.task) return { task: null }
    try {
      const { imageUrls, ...task } = result.task
      return { task: { ...task, images: await loadImages(imageUrls) } }
    } catch (error) {
      await withJob(job => ({ job: finishItem(job, result.task.index, 'failed', error.message) }))
      return { task: null, error: error.message }
    }
  }

  if (message.type === 'fb:readResult') {
    if (tabId !== reader.tabId || !reader.resolve) return null
    if (message.error) reader.reject(new Error(message.error))
    else reader.resolve(message.data || {})
    return { ok: true }
  }

  if (message.type === 'fb:heartbeat') return { ok: true }

  if (message.type === 'fb:result') {
    const { status, error = '' } = message
    const result = await withJob(job => {
      const index = job?.items.findIndex(item => item.tabId === tabId && !FINAL.has(item.status)) ?? -1
      if (index === -1) return null
      if (status === 'waiting_user') {
        return { job: { ...job, items: job.items.map((it, i) => (i === index ? { ...it, status } : it)) } }
      }
      // Facebook limited the account: stop the whole run instead of opening the next group.
      if (status === 'blocked') return { job: blockJob(job, index, error || 'Facebook จำกัดบัญชี'), blocked: true }
      if (!['posted', 'skipped', 'failed'].includes(status)) return null
      return { job: finishItem(job, index, status, error), closeTab: status === 'posted' && job.mode === 'auto' }
    })
    if (result?.blocked) await chrome.alarms.clear(ALARM)
    if (result?.closeTab) setTimeout(() => chrome.tabs.remove(tabId).catch(() => {}), 4000)
    return { ok: true }
  }
  return null
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = String(message?.type || '')
  const handler = type.startsWith('admin:') ? handleAdmin : type.startsWith('fb:') ? handleFacebook : null
  if (!handler) return false
  handler(message, sender)
    .then(sendResponse)
    .catch(error => sendResponse({ ok: false, error: String(error?.message || error) }))
  return true
})

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === ALARM) {
    withJob(async job => (job?.state === 'waiting' ? { job: await advance(job) } : null))
  }
  if (alarm.name === DAILY_TRACK) {
    const { trackPosts = [] } = await chrome.storage.local.get('trackPosts')
    if (trackPosts.length && !reader.running) runTrack(trackPosts, { focused: false })
  }
})

chrome.tabs.onRemoved.addListener(tabId => {
  // Closing the reader window stops the run.
  if (tabId === reader.tabId) {
    reader.aborted = true
    reader.reject?.(new Error('ปิดหน้าต่างก่อนอ่านเสร็จ'))
  }
  // A posting tab closed before it finished counts as skipped.
  withJob(job => {
    const index = job?.items.findIndex(item => item.tabId === tabId && !FINAL.has(item.status)) ?? -1
    if (index === -1 || job.state === 'cancelled') return null
    return { job: finishItem(job, index, 'skipped', 'ปิดแท็บก่อนโพส') }
  })
})
