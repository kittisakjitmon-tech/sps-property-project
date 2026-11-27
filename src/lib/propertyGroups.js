// One listing can cover several locations and several house types.
// The main form fields hold the first location and type; extra ones live in `locations` / `variants`.
// Top-level price, priceMax and type stay filled so cards, search and older readers keep working.
import { parseCoordinatesFromUrl } from './googleMapsUrl.js'

const text = v => String(v ?? '').trim()
const num = v => {
  if (v == null || v === '') return null
  const n = Number(String(v).replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export const emptyLocation = () => ({ label: '', locationDisplay: '', province: '', district: '', subDistrict: '', mapUrl: '', lat: null, lng: null })
export const emptyVariant = () => ({ label: '', type: '', price: '', priceMax: '', bankPrice: '', bedrooms: '', bathrooms: '', landAreaSqw: '', usableAreaSqm: '' })

export function normalizeLocation(l = {}) {
  const mapUrl = text(l.mapUrl)
  let lat = num(l.lat), lng = num(l.lng)
  if ((lat == null || lng == null) && mapUrl) {
    const c = parseCoordinatesFromUrl(mapUrl)
    if (c) { lat = c.lat; lng = c.lng }
  }
  return { label: text(l.label), locationDisplay: text(l.locationDisplay), province: text(l.province), district: text(l.district), subDistrict: text(l.subDistrict), mapUrl, lat, lng }
}

export function normalizeVariant(v = {}) {
  return {
    label: text(v.label), type: text(v.type), price: num(v.price), priceMax: num(v.priceMax), bankPrice: num(v.bankPrice),
    bedrooms: num(v.bedrooms), bathrooms: num(v.bathrooms), landAreaSqw: num(v.landAreaSqw), usableAreaSqm: num(v.usableAreaSqm),
  }
}

const hasLocation = l => Boolean(l.locationDisplay || l.subDistrict)
const hasVariant = v => Boolean(v.type || v.price != null || v.label)

/** Problems that block saving, as Thai messages. */
export function groupIssues({ extraLocations = [], extraVariants = [] }) {
  const issues = []
  extraLocations.map(normalizeLocation).forEach((l, i) => {
    if (!hasLocation(l)) return
    if (!l.province || !l.subDistrict) issues.push(`ทำเลเพิ่มเติมที่ ${i + 1}: กรุณาเลือกพื้นที่จากรายการค้นหา (ตำบล/อำเภอ/จังหวัด)`)
  })
  extraVariants.map(normalizeVariant).forEach((v, i) => {
    if (!hasVariant(v)) return
    if (!v.type) issues.push(`แบบบ้านเพิ่มเติมที่ ${i + 1}: กรุณาเลือกประเภททรัพย์`)
    if (v.price == null) issues.push(`แบบบ้านเพิ่มเติมที่ ${i + 1}: กรุณาใส่ราคาต่ำสุด`)
    if (v.price != null && v.priceMax != null && v.priceMax < v.price) issues.push(`แบบบ้านเพิ่มเติมที่ ${i + 1}: ราคาสูงสุดต้องไม่น้อยกว่าราคาต่ำสุด`)
  })
  return issues
}

/**
 * Build the stored groups from the main form fields plus the extra rows.
 * Returns `locations` / `variants` (null when the listing has just one) and the summary price range.
 */
export function buildGroups({ main, mainVariant, extraLocations = [], extraVariants = [] }) {
  const locations = [normalizeLocation(main), ...extraLocations.map(normalizeLocation).filter(hasLocation)]
  const variants = [normalizeVariant(mainVariant), ...extraVariants.map(normalizeVariant).filter(hasVariant)]
  const lows = variants.map(v => v.price).filter(p => p != null)
  const highs = variants.map(v => v.priceMax ?? v.price).filter(p => p != null)
  const price = lows.length ? Math.min(...lows) : null
  const high = highs.length ? Math.max(...highs) : null
  return {
    locations: locations.length > 1 ? locations : null,
    variants: variants.length > 1 ? variants : null,
    price,
    priceMax: high != null && price != null && high > price ? high : null,
    types: [...new Set(variants.map(v => v.type).filter(Boolean))],
  }
}

/** Split a stored property back into the main fields and the extra rows for editing. */
export function splitGroups(property = {}) {
  const locations = Array.isArray(property.locations) ? property.locations : []
  const variants = Array.isArray(property.variants) ? property.variants : []
  const toRow = (o, empty) => Object.fromEntries(Object.entries({ ...empty(), ...o }).map(([k, v]) => [k, v == null ? (k === 'lat' || k === 'lng' ? null : '') : v]))
  return {
    mainVariant: variants[0] || null,
    mainLocationLabel: locations[0]?.label || '',
    mainVariantLabel: variants[0]?.label || '',
    extraLocations: locations.slice(1).map(l => toRow(l, emptyLocation)),
    extraVariants: variants.slice(1).map(v => toRow(v, emptyVariant)),
  }
}
