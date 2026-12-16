// Text and link rules for posting a listing to Facebook groups (no React, no Firebase).
import { formatPropertyPrice } from '../../lib/priceFormat.js'

// Opening lines rotated per group so the same text is not pasted into every group. Written the way
// an agent would type them: no emoji, no sales slogans, no ครับ/ค่ะ (the poster could be anyone).
export const OPENERS = [
  '',
  'หลังนี้ยังว่างอยู่ ใครหาบ้านแถวนี้ลองดู',
  'มีบ้านมาแนะนำอีกหลัง',
  'อัปเดตบ้านที่ยังว่างอยู่',
  'ใครหาบ้านโซนนี้อยู่ ลองดูหลังนี้',
]

const MAX_DESCRIPTION = 1500
const text = v => String(v ?? '').trim()

// Emoji, flags, skin tones and the joiners between them. Keycap digits keep their digit.
const EMOJI = /\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|\uFE0F|\u200D|\u20E3/gu

/** Text without emoji; spaces left behind are tidied line by line, blank lines are kept. */
export function withoutEmoji(value) {
  return String(value ?? '')
    .replace(EMOJI, '')
    .split('\n')
    .map(line => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .trim()
}

function locationLine(property) {
  if (text(property.locationDisplay)) return text(property.locationDisplay)
  const l = property.location || {}
  return [l.subDistrict, l.district, l.province].map(text).filter(Boolean).join(' ')
}

function specLine(property) {
  const parts = []
  if (Number(property.bedrooms) > 0) parts.push(`${property.bedrooms} ห้องนอน`)
  if (Number(property.bathrooms) > 0) parts.push(`${property.bathrooms} ห้องน้ำ`)
  if (Number(property.landAreaSqw) > 0) parts.push(`ที่ดิน ${property.landAreaSqw} ตร.ว.`)
  if (Number(property.usableAreaSqm) > 0) parts.push(`พื้นที่ใช้สอย ${property.usableAreaSqm} ตร.ม.`)
  return parts.join(' ')
}

/**
 * Default post text for a listing, in plain lines with no emoji (emoji in the listing's own title or
 * description are taken out too). `link` is the full public URL, or '' to leave it out.
 */
export function buildPostText(property, { link = '' } = {}) {
  if (!property) return ''
  const description = withoutEmoji(property.description)
  const price = property.price != null && property.price !== '' ? formatPropertyPrice(property, property.showPrice === false) : ''
  const place = withoutEmoji(locationLine(property))
  const head = [
    withoutEmoji(property.title),
    price && `ราคา ${price}`,
    place && `ทำเล ${place}`,
    specLine(property),
  ]
  const body = [description.length > MAX_DESCRIPTION ? `${description.slice(0, MAX_DESCRIPTION).trimEnd()}…` : description]
  const foot = [
    link && `ดูรูปและรายละเอียดเพิ่มเติม: ${link}`,
    text(property.displayId) && `รหัสทรัพย์: ${text(property.displayId)}`,
  ]
  // Sections are separated by one blank line; empty lines and sections are dropped.
  return [head, body, foot]
    .map(section => section.filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n')
}

/** The text for the n-th group: the same body with a rotated opening line when `vary` is on. */
export function textForGroup(baseText, index, vary = true) {
  const opener = vary ? OPENERS[index % OPENERS.length] : ''
  return opener ? `${opener}\n\n${baseText}` : baseText
}

/** Cuts text to `max` characters (ending in …) for channels with a caption limit. */
export function fitText(value, max) {
  const t = String(value ?? '')
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/**
 * Accepts a group link in any common form (m., web., with /posts/…, ?ref=…) and returns
 * https://www.facebook.com/groups/<id-or-name>, or '' when it is not a group link.
 */
export function normalizeGroupUrl(input) {
  let url
  try {
    url = new URL(text(input).replace(/^(?!https?:\/\/)/, 'https://'))
  } catch {
    return ''
  }
  if (!/(^|\.)facebook\.com$/.test(url.hostname)) return ''
  const match = url.pathname.match(/^\/groups\/([A-Za-z0-9._-]+)/)
  return match ? `https://www.facebook.com/groups/${match[1]}` : ''
}

// Words in a group's name that mean it is about homes, land or renting. English words need whole-word
// matches so "Thailand" is not "land" and "warehouse" is not "house".
const PROPERTY_WORDS = /คอนโด|ที่ดิน|อสังหา|ทาวน์โฮม|ทาวน์เฮ้าส์|ทาวน์เฮาส์|ทาวเฮาส์|อพาร์ทเม้นท์|อพาร์ตเมนต์|ห้องเช่า|หอพัก|ขายฝาก|ขายบ้าน|เช่าบ้าน|ซื้อบ้าน|บ้านมือสอง|บ้านเดี่ยว|บ้านแฝด|บ้านใหม่|\b(?:real\s*estate|propert(?:y|ies)|condos?|homes?|houses?|land|realty|apartments?)\b/i
// "บ้าน" alone also appears in job and service groups ("แม่บ้าน", "ทำความสะอาดบ้าน") and in place
// names ("บ้านบึง"), so it only counts when the name is not about jobs or services.
const JOBS_OR_SERVICES = /หางาน|รับสมัคร|สมัครงาน|แม่บ้าน|ทำความสะอาด|รับจ้าง|ขนย้าย|\b(?:jobs?|hiring)\b/i

/** True when a group's name says it is about homes or property, so it can be picked by default. */
export function isPropertyGroup(name) {
  const t = text(name)
  if (PROPERTY_WORDS.test(t)) return true
  return !JOBS_OR_SERVICES.test(t) && t.includes('บ้าน')
}

/** Days since a Firestore timestamp (or null when never). */
export function daysSince(timestamp, now = Date.now()) {
  const seconds = timestamp?.seconds ?? timestamp?._seconds
  if (!seconds) return null
  return Math.floor((now - seconds * 1000) / 86400000)
}

const millis = timestamp => (timestamp?.seconds ?? timestamp?._seconds ?? 0) * 1000

/** Firestore id of one result row in fb_group_posts. */
export const postKey = (jobId, index) => `${jobId}_${index}`

/** True when version `a` (e.g. "1.0.0") is older than `b`. */
export function isOlderVersion(a, b) {
  return String(a || '0').localeCompare(String(b || '0'), undefined, { numeric: true }) < 0
}

/**
 * Picks a house for each group: one never posted there first, then the one posted there longest
 * ago, then the one used least in this run (so houses take turns). `overrides` ({ groupId: code })
 * wins when it names a chosen house. Returns { groupId: code }.
 */
export function assignHouses(groupIds, houseCodes, history = [], overrides = {}) {
  if (!houseCodes.length) return {}
  const last = new Map()
  for (const row of history) {
    if (row.status !== 'posted') continue
    const key = `${row.groupId}|${row.propertyCode}`
    last.set(key, Math.max(last.get(key) || 0, millis(row.finishedAt)))
  }
  const used = new Map(houseCodes.map(code => [code, 0]))
  const plan = {}
  for (const groupId of groupIds) {
    let code = houseCodes.includes(overrides[groupId]) ? overrides[groupId] : null
    if (!code) {
      code = [...houseCodes].sort((a, b) =>
        (last.get(`${groupId}|${a}`) || 0) - (last.get(`${groupId}|${b}`) || 0)
        || used.get(a) - used.get(b)
        || houseCodes.indexOf(a) - houseCodes.indexOf(b))[0]
    }
    plan[groupId] = code
    used.set(code, used.get(code) + 1)
  }
  return plan
}

/** Per house: posts sent, published, pending and comment totals (history rows from fb_group_posts). */
export function summarizeByHouse(history) {
  const byCode = new Map()
  for (const row of history) {
    if (!row.propertyCode || row.status !== 'posted') continue
    const s = byCode.get(row.propertyCode) || { code: row.propertyCode, posted: 0, published: 0, pending: 0, comments: 0, reactions: 0, groups: new Set() }
    s.posted += 1
    s.groups.add(row.groupId)
    if (row.track?.status === 'published') s.published += 1
    if (row.track?.status === 'pending') s.pending += 1
    s.comments += Number(row.track?.comments) || 0
    s.reactions += Number(row.track?.reactions) || 0
    byCode.set(row.propertyCode, s)
  }
  return [...byCode.values()].map(s => ({ ...s, groups: s.groups.size })).sort((a, b) => b.posted - a.posted)
}

/** Comments that arrived since the team last marked the post as read. */
export function newComments(row) {
  const total = Number(row.track?.comments) || 0
  return Math.max(0, total - (Number(row.commentsSeen) || 0))
}
