/* global chrome */
// Background worker: keeps the posting queue, opens one group tab at a time, hands the
// Facebook tab its text and images, and reports progress to the admin page.
// The worker can be stopped by Chrome at any time, so all state lives in chrome.storage.local
// and the gap between groups uses chrome.alarms.
import { FINAL, buildJob, cancelJob, nextQueuedIndex, randomDelaySec } from './job.js'

const ALARM = 'sps-next-group'
const ADMIN_ORIGINS = new Set([
  'https://spspropertysolution.com',
  'https://www.spspropertysolution.com',
  'https://sps-property.web.app',
  'https://sps-property.firebaseapp.com',
])
const isAdminOrigin = origin => ADMIN_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '')

// One state change at a time, even when messages arrive together.
let lock = Promise.resolve()
function withJob(change) {
  const run = lock.then(async () => {
    const { job = null, adminTabId = null } = await chrome.storage.local.get(['job', 'adminTabId'])
    const result = await change(job, adminTabId)
    if (result && 'job' in result) {
      await chrome.storage.local.set({ job: result.job })
      notify(result.job, adminTabId)
    }
    return result
  })
  lock = run.catch(() => {})
  return run
}

function notify(job, adminTabId) {
  chrome.action.setBadgeText({ text: job?.state === 'running' || job?.state === 'waiting' ? String(job.items.filter(i => !FINAL.has(i.status)).length) : '' })
  if (adminTabId != null) chrome.tabs.sendMessage(adminTabId, { type: 'progress', job: publicJob(job) }).catch(() => {})
}

// What the admin page sees: no tab ids.
function publicJob(job) {
  if (!job) return null
  return { ...job, items: job.items.map(({ tabId, ...item }) => { void tabId; return item }) }
}

async function openItem(job, index) {
  const item = job.items[index]
  const tab = await chrome.tabs.create({ url: item.groupUrl, active: true })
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
  const delayMs = randomDelaySec(job) * 1000
  const nextAt = Date.now() + delayMs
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

// ── Admin page ────────────────────────────────────────────────────────────────
async function handleAdmin(message, sender) {
  if (!isAdminOrigin(sender.origin)) return { ok: false, error: 'หน้านี้ไม่ได้รับอนุญาต' }
  await chrome.storage.local.set({ adminTabId: sender.tab?.id ?? null })

  if (message.type === 'admin:status') {
    const { job = null } = await chrome.storage.local.get('job')
    return { ok: true, job: publicJob(job) }
  }

  if (message.type === 'admin:cancel') {
    await chrome.alarms.clear(ALARM)
    const result = await withJob(job => (job ? { job: cancelJob(job) } : null))
    return { ok: true, job: publicJob(result?.job ?? null) }
  }

  if (message.type === 'admin:start') {
    const built = buildJob(message.payload)
    if (built.error) return { ok: false, error: built.error }
    const result = await withJob(async current => {
      if (current && (current.state === 'running' || current.state === 'waiting')) return { busy: true }
      await chrome.alarms.clear(ALARM)
      return { job: await advance(built.job) }
    })
    if (result.busy) return { ok: false, error: 'ยังมีงานโพสค้างอยู่ กด "หยุด" ก่อนเริ่มงานใหม่' }
    return { ok: true, job: publicJob(result.job) }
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
    const result = await withJob(job => {
      const index = job?.items.findIndex(item => item.tabId === tabId && item.status === 'opening') ?? -1
      if (index === -1) return { task: null }
      const items = job.items.map((it, i) => (i === index ? { ...it, status: 'filling' } : it))
      return { job: { ...job, items }, task: { index, text: job.items[index].text, mode: job.mode, groupName: job.items[index].groupName } }
    })
    if (!result.task) return { task: null }
    try {
      const { job } = await chrome.storage.local.get('job')
      return { task: { ...result.task, images: await loadImages(job.images) } }
    } catch (error) {
      await withJob(job => ({ job: finishItem(job, result.task.index, 'failed', error.message) }))
      return { task: null, error: error.message }
    }
  }

  if (message.type === 'fb:result') {
    const { status, error = '' } = message
    const result = await withJob(job => {
      const index = job?.items.findIndex(item => item.tabId === tabId && !FINAL.has(item.status)) ?? -1
      if (index === -1) return null
      if (status === 'waiting_user') {
        return { job: { ...job, items: job.items.map((it, i) => (i === index ? { ...it, status } : it)) } }
      }
      if (!['posted', 'skipped', 'failed'].includes(status)) return null
      return { job: finishItem(job, index, status, error), closeTab: status === 'posted' && job.mode === 'auto' }
    })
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

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== ALARM) return
  withJob(async job => (job?.state === 'waiting' ? { job: await advance(job) } : null))
})

// A group tab closed before it finished counts as skipped.
chrome.tabs.onRemoved.addListener(tabId => {
  withJob(job => {
    const index = job?.items.findIndex(item => item.tabId === tabId && !FINAL.has(item.status)) ?? -1
    if (index === -1 || job.state === 'cancelled') return null
    return { job: finishItem(job, index, 'skipped', 'ปิดแท็บก่อนโพส') }
  })
})
