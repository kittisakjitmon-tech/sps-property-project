import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGroups, splitGroups, groupIssues } from './propertyGroups.js'

const main = { locationDisplay: 'บ้านเก่า ซอย 6', province: 'ชลบุรี', district: 'พานทอง', subDistrict: 'บ้านเก่า', mapUrl: '' }
const mainVariant = { label: 'Type A', type: 'SPS-TH-2CLASS-ID', price: '1500000', priceMax: '1800000', bedrooms: '3', bathrooms: '3' }

test('single location and type store no groups', () => {
  const g = buildGroups({ main, mainVariant: { type: 'SPS-S-1CLASS-ID', price: 2000000 } })
  assert.equal(g.locations, null)
  assert.equal(g.variants, null)
  assert.equal(g.price, 2000000)
  assert.equal(g.priceMax, null)
})

test('price range spans every type, using priceMax when given', () => {
  const g = buildGroups({ main, mainVariant, extraVariants: [{ type: 'SPS-TW-2CLASS-ID', price: '1,200,000' }, { type: 'SPS-S-2CLASS-ID', price: 2100000, priceMax: 2600000 }] })
  assert.equal(g.price, 1200000)
  assert.equal(g.priceMax, 2600000)
  assert.equal(g.variants.length, 3)
  assert.deepEqual(g.types, ['SPS-TH-2CLASS-ID', 'SPS-TW-2CLASS-ID', 'SPS-S-2CLASS-ID'])
})

test('empty extra rows are dropped and map links give coordinates', () => {
  const g = buildGroups({ main, mainVariant, extraLocations: [{ locationDisplay: '' }, { locationDisplay: 'มาบสามเกลียว', province: 'ชลบุรี', district: 'เมืองชลบุรี', subDistrict: 'ดอนหัวฬ่อ', mapUrl: 'https://www.google.com/maps?q=13.41,101.02' }] })
  assert.equal(g.locations.length, 2)
  assert.equal(g.locations[1].lat, 13.41)
  assert.equal(g.locations[1].lng, 101.02)
})

test('issues flag rows missing a picked area, a type or a price', () => {
  const issues = groupIssues({ extraLocations: [{ locationDisplay: 'พิมพ์เอง' }], extraVariants: [{ label: 'Type B' }, { type: 'SPS-S-1CLASS-ID', price: 3, priceMax: 2 }] })
  assert.equal(issues.length, 4)
})

test('splitGroups round-trips extras for editing', () => {
  const g = buildGroups({ main: { ...main, label: 'PP25' }, mainVariant, extraLocations: [{ label: 'PP26', locationDisplay: 'มาบสามเกลียว', province: 'ชลบุรี', district: 'เมืองชลบุรี', subDistrict: 'ดอนหัวฬ่อ' }] })
  const s = splitGroups({ locations: g.locations, variants: g.variants })
  assert.equal(s.mainLocationLabel, 'PP25')
  assert.equal(s.extraLocations.length, 1)
  assert.equal(s.extraLocations[0].label, 'PP26')
  assert.equal(s.extraVariants.length, 0)
})
