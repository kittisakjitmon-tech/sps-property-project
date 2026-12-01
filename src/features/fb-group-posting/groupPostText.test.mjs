import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPostText, daysSince, normalizeGroupUrl, textForGroup } from './groupPostText.js'

const property = {
  title: 'บ้านแฝด 1 ชั้น คลองตำหรุ',
  displayId: 'SPS-TW-12',
  price: 2500000,
  bedrooms: 3,
  bathrooms: 2,
  landAreaSqw: 35,
  locationDisplay: 'คลองตำหรุ–ม.ศรีปทุม',
  description: 'ฟรีค่าโอน',
}

test('post text has title, price, place, specs, body, link and code', () => {
  const out = buildPostText(property, { link: 'https://spspropertysolution.com/p/abc' })
  assert.equal(out, [
    '🏠 บ้านแฝด 1 ชั้น คลองตำหรุ',
    '💰 ราคา 2,500,000 บาท',
    '📍 คลองตำหรุ–ม.ศรีปทุม',
    '🛏 3 ห้องนอน · 2 ห้องน้ำ · 35 ตร.ว.',
    '',
    'ฟรีค่าโอน',
    '',
    'ดูรูปและรายละเอียดเพิ่มเติม: https://spspropertysolution.com/p/abc',
    'รหัสทรัพย์: SPS-TW-12',
  ].join('\n'))
})

test('missing parts leave no empty lines', () => {
  const out = buildPostText({ title: 'บ้าน', location: { district: 'พานทอง', province: 'ชลบุรี' } })
  assert.equal(out, '🏠 บ้าน\n📍 พานทอง ชลบุรี')
})

test('opening line rotates per group only when asked', () => {
  assert.equal(textForGroup('ข้อความ', 0), 'ข้อความ')
  assert.match(textForGroup('ข้อความ', 1), /^🏡 .+\n\nข้อความ$/)
  assert.equal(textForGroup('ข้อความ', 1, false), 'ข้อความ')
})

test('group links are normalised', () => {
  assert.equal(normalizeGroupUrl('https://m.facebook.com/groups/123456/posts/789?ref=share'), 'https://www.facebook.com/groups/123456')
  assert.equal(normalizeGroupUrl('facebook.com/groups/baan.chonburi/'), 'https://www.facebook.com/groups/baan.chonburi')
  assert.equal(normalizeGroupUrl('https://www.facebook.com/somepage'), '')
  assert.equal(normalizeGroupUrl('https://evilfacebook.com/groups/1'), '')
  assert.equal(normalizeGroupUrl('ไม่ใช่ลิงก์'), '')
})

test('days since a timestamp', () => {
  assert.equal(daysSince(null), null)
  assert.equal(daysSince({ seconds: 0 }, 3 * 86400000 + 5), null)
  assert.equal(daysSince({ seconds: 100 }, 100000 + 2 * 86400000), 2)
})
