import test from 'node:test'
import assert from 'node:assert/strict'
import { assignHouses, buildPostText, daysSince, fitText, isOlderVersion, isPropertyGroup, newComments, normalizeGroupUrl, OPENERS, summarizeByHouse, textForGroup, withoutEmoji } from './groupPostText.js'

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
    'บ้านแฝด 1 ชั้น คลองตำหรุ',
    'ราคา 2,500,000 บาท',
    'ทำเล คลองตำหรุ–ม.ศรีปทุม',
    '3 ห้องนอน 2 ห้องน้ำ ที่ดิน 35 ตร.ว.',
    '',
    'ฟรีค่าโอน',
    '',
    'ดูรูปและรายละเอียดเพิ่มเติม: https://spspropertysolution.com/p/abc',
    'รหัสทรัพย์: SPS-TW-12',
  ].join('\n'))
})

test('missing parts leave no empty lines', () => {
  const out = buildPostText({ title: 'บ้าน', location: { district: 'พานทอง', province: 'ชลบุรี' } })
  assert.equal(out, 'บ้าน\nทำเล พานทอง ชลบุรี')
})

test('opening line rotates per group only when asked', () => {
  assert.equal(textForGroup('ข้อความ', 0), 'ข้อความ')
  assert.match(textForGroup('ข้อความ', 1), /^\S.+\n\nข้อความ$/)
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

const at = days => ({ seconds: days * 86400 })

test('houses take turns across groups', () => {
  assert.deepEqual(assignHouses(['g1', 'g2', 'g3', 'g4'], ['A', 'B', 'C']), { g1: 'A', g2: 'B', g3: 'C', g4: 'A' })
  assert.deepEqual(assignHouses(['g1'], []), {})
})

test('a house not yet posted in a group comes first, then the oldest', () => {
  const history = [
    { groupId: 'g1', propertyCode: 'A', status: 'posted', finishedAt: at(5) },
    { groupId: 'g1', propertyCode: 'B', status: 'posted', finishedAt: at(2) },
    { groupId: 'g2', propertyCode: 'A', status: 'failed', finishedAt: at(9) },
  ]
  assert.deepEqual(assignHouses(['g1', 'g2'], ['A', 'B', 'C'], history), { g1: 'C', g2: 'A' })
  assert.deepEqual(assignHouses(['g1'], ['A', 'B'], history), { g1: 'B' })
})

test('a manual choice wins only when that house is in the run', () => {
  assert.deepEqual(assignHouses(['g1', 'g2'], ['A', 'B'], [], { g1: 'B', g2: 'Z' }), { g1: 'B', g2: 'A' })
})

test('house summary and new comments', () => {
  const rows = [
    { propertyCode: 'A', groupId: 'g1', status: 'posted', track: { status: 'published', comments: 3, reactions: 5 } },
    { propertyCode: 'A', groupId: 'g2', status: 'posted', track: { status: 'pending' } },
    { propertyCode: 'A', groupId: 'g2', status: 'failed' },
    { propertyCode: 'B', groupId: 'g1', status: 'posted' },
  ]
  assert.deepEqual(summarizeByHouse(rows), [
    { code: 'A', posted: 2, published: 1, pending: 1, comments: 3, reactions: 5, groups: 2 },
    { code: 'B', posted: 1, published: 0, pending: 0, comments: 0, reactions: 0, groups: 1 },
  ])
  assert.equal(newComments({ track: { comments: 5 }, commentsSeen: 3 }), 2)
  assert.equal(newComments({}), 0)
})

test('version compare', () => {
  assert.equal(isOlderVersion('1.0.0', '1.1.0'), true)
  assert.equal(isOlderVersion('1.10.0', '1.9.0'), false)
  assert.equal(isOlderVersion('1.1.0', '1.1.0'), false)
})

test('fitText keeps short text and cuts long text with an ellipsis', () => {
  assert.equal(fitText('abc', 5), 'abc')
  assert.equal(fitText('abcdefgh', 5), 'abcd…')
  assert.equal(fitText('abcdefgh', 5).length, 5)
})

test('isPropertyGroup picks house and property groups by name', () => {
  for (const name of ['ซื้อขายบ้านชลบุรี', 'ขายบ้านศรีราชา แหลมฉบัง เครือสหพัฒน์', 'อมตะ ชลบุรี เช่า ขาย บ้าน คอนโด',
    'ซื้อ ขาย บ้าน อมตะนคร พานทอง พนัสนิคม ชลบุรี ระยอง', 'ซื้อขาย บ้าน ที่ดิน ชลบุรี บางแสน ศรีราชา บ้านบึง พานทอง',
    'บ้านใหม่ บ้านมือสอง ชลบุรี', 'ซื้อขาย คอนโด ศรีราชา', 'ที่ดินแปลงสวย', 'อสังหาริมทรัพย์ ภาคตะวันออก', 'Pattaya Condo for Sale', 'Chonburi Real Estate', 'Homes for rent Rayong', 'ห้องเช่า อมตะนคร']) {
    assert.equal(isPropertyGroup(name), true, name)
  }
  // Real names from a test run: these were ticked by mistake before.
  for (const name of ['ตลาดนัดพานทอง', 'Thailand Travel', 'ขายรถมือสอง ชลบุรี', 'Warehouse jobs', 'คนรักแมว', '', null,
    'แม่บ้านทำความสะอาดบ้าน รายวัน/รายชั่วโมง ศรีราชา ชลบุรี', 'หางานแม่บ้าน อยู่หน้าร้าน ชลบุรี บางแสน', 'กลุ่ม "หางานแม่บ้าน ชลบุรี "',
    'หานายหน้า หาพันธมิตร TikTok Shop Thailand', 'JobThai Programmer WFH - หางานโปรแกรมเมอร์ งานไอที ทำงาน', 'หางาน บ้านบึง',
    'Ragnarok Gravity Thailand [ซื้อ•ขาย•ประมูล•คราม่า] Sv.Chaos']) {
    assert.equal(isPropertyGroup(name), false, String(name))
  }
})

test('post text has no emoji, even when the listing has some', () => {
  const out = buildPostText({ ...property, title: '🏡 บ้านแฝด ✨', description: '✅ ฟรีค่าโอน\n\n🔥🔥 ใกล้ตลาด 1️⃣ กม.' })
  assert.doesNotMatch(out, /\p{Extended_Pictographic}/u)
  assert.match(out, /^บ้านแฝด\n/)
  assert.match(out, /\nฟรีค่าโอน\n\nใกล้ตลาด 1 กม\.\n/)
  for (const opener of OPENERS) assert.doesNotMatch(opener, /\p{Extended_Pictographic}|ครับ|ค่ะ/u)
  assert.equal(withoutEmoji('ราคา 🔥 ดี'), 'ราคา ดี')
})
