// Pure job rules shared by the background worker and its tests (no chrome.* here).

export const LIMITS = { items: 30, images: 10, textLength: 8000, minDelaySec: 30, maxDelaySec: 3600, trackPosts: 100 }

export const GROUP_URL = /^https:\/\/(www|web)\.facebook\.com\/groups\/[A-Za-z0-9._-]+\/?$/

// Where a post can go. Instagram and TikTok need at least one photo; captions have a size limit.
export const CHANNELS = {
  fb_group: { label: 'กลุ่ม Facebook', needsImages: false, maxText: LIMITS.textLength },
  fb_page: { label: 'เพจ Facebook', needsImages: false, maxText: LIMITS.textLength },
  instagram: { label: 'Instagram', needsImages: true, maxText: 2200 },
  tiktok: { label: 'TikTok', needsImages: true, maxText: 4000 },
}
export const INSTAGRAM_URL = 'https://www.instagram.com/'
export const TIKTOK_URL = 'https://www.tiktok.com/tiktokstudio/upload?from=webapp'

// Page posts go through Meta Business Suite's composer, which posts as the Page while Facebook
// stays on the personal profile (the one that is a member of the groups).
export const PAGE_ID = /^\d{5,20}$/
export const pageComposerUrl = pageId => `https://business.facebook.com/latest/composer?asset_id=${pageId}`

/** The Business Suite composer link for one Page. */
export function isPageUrl(value) {
  try {
    const url = new URL(value)
    return url.origin === 'https://business.facebook.com' && url.pathname === '/latest/composer'
      && PAGE_ID.test(url.searchParams.get('asset_id') || '')
  } catch {
    return false
  }
}

function checkUrl(channel, url) {
  if (channel === 'fb_group') return GROUP_URL.test(url) ? '' : `ลิงก์กลุ่มไม่ถูกต้อง: ${url || '(ว่าง)'}`
  if (channel === 'fb_page') return isPageUrl(url) ? '' : 'Page ID ของเพจไม่ถูกต้อง'
  if (channel === 'instagram') return url === INSTAGRAM_URL ? '' : 'ลิงก์ Instagram ไม่ถูกต้อง'
  if (channel === 'tiktok') return url === TIKTOK_URL ? '' : 'ลิงก์ TikTok ไม่ถูกต้อง'
  return 'ไม่รู้จักช่องทางโพส'
}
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
  if (!items.length) return { error: 'ยังไม่ได้เลือกกลุ่มหรือช่องทาง' }
  if (items.length > LIMITS.items) return { error: `ส่งได้ครั้งละไม่เกิน ${LIMITS.items} โพส` }

  const cleanItems = []
  for (const item of items) {
    // v1.1 admin pages send only groups (groupUrl, no channel).
    const channel = Object.hasOwn(CHANNELS, item?.channel) ? item.channel : item?.channel ? '' : 'fb_group'
    const url = String(item?.url || item?.groupUrl || '').trim()
    const text = String(item?.text || '')
    const images = Array.isArray(item?.images) ? item.images : sharedImages
    const urlError = checkUrl(channel, url)
    if (urlError) return { error: urlError }
    const rules = CHANNELS[channel]
    if (!text.trim()) return { error: 'ข้อความโพสว่าง' }
    if (text.length > rules.maxText) return { error: `ข้อความ ${rules.label} ยาวเกิน ${rules.maxText} ตัวอักษร` }
    if (images.length > LIMITS.images) return { error: `แนบรูปได้ไม่เกิน ${LIMITS.images} รูปต่อโพส` }
    if (rules.needsImages && !images.length) return { error: `${rules.label} ต้องมีรูปอย่างน้อย 1 รูป` }
    if (!images.every(isImageUrl)) return { error: 'รูปต้องมาจาก Cloudinary หรือ Firebase Storage' }
    cleanItems.push({
      channel,
      url,
      groupId: String(item.groupId || ''),
      groupName: String(item.groupName || rules.label),
      groupUrl: channel === 'fb_group' ? url : '',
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
 * Facebook limited the account (a temporary block or an identity check). The post that hit it fails
 * and the rest of the run is not tried, because more posts would only make the block longer.
 */
export function blockJob(job, index, reason, now = Date.now()) {
  return {
    ...job,
    state: 'blocked',
    nextAt: null,
    blockedReason: reason,
    blockedAt: now,
    items: job.items.map((item, i) => {
      if (i === index) return { ...item, status: 'failed', error: reason, finishedAt: now }
      return FINAL.has(item.status) ? item : { ...item, status: 'cancelled', error: 'ไม่ได้โพส เพราะ Facebook จำกัดบัญชีระหว่างรอบนี้' }
    }),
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
