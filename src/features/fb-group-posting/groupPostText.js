// Text and link rules for posting a listing to Facebook groups (no React, no Firebase).
import { formatPropertyPrice } from '../../lib/priceFormat.js'

// Opening lines rotated per group so the same text is not pasted into every group.
export const OPENERS = [
  '',
  '🏡 บ้านพร้อมอยู่ ทำเลดี',
  '📍 แนะนำบ้านน่าสนใจ',
  '✨ อัปเดตบ้านว่างล่าสุด',
  '🔑 ยังว่างอยู่ สนใจทักได้เลย',
]

const MAX_DESCRIPTION = 1500
const text = v => String(v ?? '').trim()

function locationLine(property) {
  if (text(property.locationDisplay)) return text(property.locationDisplay)
  const l = property.location || {}
  return [l.subDistrict, l.district, l.province].map(text).filter(Boolean).join(' ')
}

function specLine(property) {
  const parts = []
  if (Number(property.bedrooms) > 0) parts.push(`${property.bedrooms} ห้องนอน`)
  if (Number(property.bathrooms) > 0) parts.push(`${property.bathrooms} ห้องน้ำ`)
  if (Number(property.landAreaSqw) > 0) parts.push(`${property.landAreaSqw} ตร.ว.`)
  if (Number(property.usableAreaSqm) > 0) parts.push(`${property.usableAreaSqm} ตร.ม.`)
  return parts.join(' · ')
}

/** Default post text for a listing. `link` is the full public URL, or '' to leave it out. */
export function buildPostText(property, { link = '' } = {}) {
  if (!property) return ''
  const description = text(property.description)
  const price = property.price != null && property.price !== '' ? formatPropertyPrice(property, property.showPrice === false) : ''
  const head = [
    `🏠 ${text(property.title)}`,
    price && `💰 ราคา ${price}`,
    locationLine(property) && `📍 ${locationLine(property)}`,
    specLine(property) && `🛏 ${specLine(property)}`,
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

/** Days since a Firestore timestamp (or null when never). */
export function daysSince(timestamp, now = Date.now()) {
  const seconds = timestamp?.seconds ?? timestamp?._seconds
  if (!seconds) return null
  return Math.floor((now - seconds * 1000) / 86400000)
}
