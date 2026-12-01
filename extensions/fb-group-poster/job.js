// Pure job rules shared by the background worker and its tests (no chrome.* here).

export const LIMITS = { items: 30, images: 10, textLength: 8000, minDelaySec: 30, maxDelaySec: 3600, trackPosts: 100 }

export const GROUP_URL = /^https:\/\/(www|web)\.facebook\.com\/groups\/[A-Za-z0-9._-]+\/?$/
const IMAGE_HOSTS = new Set(['res.cloudinary.com', 'firebasestorage.googleapis.com', 'storage.googleapis.com'])

export const FINAL = new Set(['posted', 'skipped', 'failed', 'cancelled'])

function isImageUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && IMAGE_HOSTS.has(url.hostname)
  } catch {
    return false
  }
}

/**
 * Checks what the admin page sent. Returns { job } or { error } (Thai message).
 * Each item may carry its own house (propertyCode) and images; `payload.images` is the
 * fallback for items without any (v1.0 admin pages send only that).
 */
export function buildJob(payload, now = Date.now()) {
  const items = Array.isArray(payload?.items) ? payload.items : []
  const sharedImages = Array.isArray(payload?.images) ? payload.images : []
  if (!items.length) return { error: 'ยังไม่ได้เลือกกลุ่ม' }
  if (items.length > LIMITS.items) return { error: `ส่งได้ครั้งละไม่เกิน ${LIMITS.items} โพส` }

  const cleanItems = []
  for (const item of items) {
    const groupUrl = String(item?.groupUrl || '').trim()
    const text = String(item?.text || '')
    const images = Array.isArray(item?.images) ? item.images : sharedImages
    if (!GROUP_URL.test(groupUrl)) return { error: `ลิงก์กลุ่มไม่ถูกต้อง: ${groupUrl || '(ว่าง)'}` }
    if (!text.trim()) return { error: 'ข้อความโพสว่าง' }
    if (text.length > LIMITS.textLength) return { error: `ข้อความยาวเกิน ${LIMITS.textLength} ตัวอักษร` }
    if (images.length > LIMITS.images) return { error: `แนบรูปได้ไม่เกิน ${LIMITS.images} รูปต่อโพส` }
    if (!images.every(isImageUrl)) return { error: 'รูปต้องมาจาก Cloudinary หรือ Firebase Storage' }
    cleanItems.push({
      groupId: String(item.groupId || ''),
      groupName: String(item.groupName || groupUrl),
      groupUrl,
      propertyId: String(item.propertyId || payload.meta?.propertyId || ''),
      propertyCode: String(item.propertyCode || payload.meta?.propertyCode || ''),
      text,
      images,
      status: 'queued',
      error: '',
      tabId: null,
      finishedAt: null,
    })
  }

  const clamp = value => Math.min(LIMITS.maxDelaySec, Math.max(LIMITS.minDelaySec, Number(value) || LIMITS.minDelaySec))
  const delayMinSec = clamp(payload.delayMinSec)
  const delayMaxSec = Math.max(delayMinSec, clamp(payload.delayMaxSec))

  return {
    job: {
      id: String(payload.jobId || `job-${now}`),
      mode: payload.mode === 'auto' ? 'auto' : 'review',
      delayMinSec,
      delayMaxSec,
      meta: payload.meta && typeof payload.meta === 'object' ? payload.meta : {},
      items: cleanItems,
      state: 'running',
      current: -1,
      nextAt: null,
      startedAt: now,
    },
  }
}

export function nextQueuedIndex(job) {
  return job.items.findIndex(item => item.status === 'queued')
}

export function randomDelaySec(job, random = Math.random) {
  return Math.round(job.delayMinSec + random() * (job.delayMaxSec - job.delayMinSec))
}

/** Marks every item still waiting as cancelled. */
export function cancelJob(job) {
  return {
    ...job,
    state: 'cancelled',
    nextAt: null,
    items: job.items.map(item => (FINAL.has(item.status) ? item : { ...item, status: 'cancelled' })),
  }
}

/**
 * Posts to check, from the admin page: [{ key, groupUrl, code, postedAt }].
 * Returns { groups: [{ groupUrl, posts }] } (one visit per group) or { error }.
 */
export function buildTrackPlan(posts, now = Date.now(), maxAgeDays = 7) {
  if (!Array.isArray(posts)) return { error: 'ไม่มีรายการโพส' }
  const oldest = now - maxAgeDays * 86400000
  const fresh = posts
    .filter(p => p && typeof p.key === 'string' && GROUP_URL.test(String(p.groupUrl || '')) && String(p.code || '').trim())
    .filter(p => !p.postedAt || Number(p.postedAt) >= oldest)
    .slice(0, LIMITS.trackPosts)
  const byGroup = new Map()
  for (const p of fresh) {
    const groupUrl = p.groupUrl.replace(/\/$/, '')
    if (!byGroup.has(groupUrl)) byGroup.set(groupUrl, [])
    byGroup.get(groupUrl).push({ key: p.key, code: String(p.code).trim(), postedAt: Number(p.postedAt) || 0 })
  }
  return { groups: [...byGroup].map(([groupUrl, list]) => ({ groupUrl, posts: list })) }
}
