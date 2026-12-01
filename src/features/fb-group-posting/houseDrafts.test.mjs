import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_IMAGES, draftsReducer, initialDrafts, propertyImages } from './houseDrafts.js'

const house = (code, images = []) => ({ displayId: code, title: `บ้าน ${code}`, images, coverImageUrl: images[0] || '' })

test('adding houses drafts text and images, no duplicates', () => {
  let s = draftsReducer(initialDrafts, { type: 'add', property: house('A', ['a1', 'a2']), link: '' })
  s = draftsReducer(s, { type: 'add', property: house('B'), link: 'https://x/b' })
  s = draftsReducer(s, { type: 'add', property: house('A'), link: '' })
  assert.deepEqual(s.houses.map(h => h.code), ['A', 'B'])
  assert.equal(s.active, 'A')
  assert.deepEqual(s.houses[0].images, ['a1', 'a2'])
  assert.match(s.houses[1].text, /https:\/\/x\/b/)
})

test('remove moves the open tab, images toggle within the limit', () => {
  let s = draftsReducer(initialDrafts, { type: 'add', property: house('A', ['a1']), link: '' })
  s = draftsReducer(s, { type: 'add', property: house('B'), link: '' })
  s = draftsReducer(s, { type: 'toggleImage', code: 'A', url: 'a1' })
  assert.deepEqual(s.houses[0].images, [])
  s = draftsReducer(s, { type: 'remove', code: 'B' })
  assert.equal(s.active, 'A')
  const many = Array.from({ length: MAX_IMAGES }, (_, i) => `u${i}`)
  let t = draftsReducer(initialDrafts, { type: 'add', property: house('C', many), link: '' })
  t = draftsReducer(t, { type: 'toggleImage', code: 'C', url: 'extra' })
  assert.equal(t.houses[0].images.length, MAX_IMAGES)
})

test('redraft rewrites every text', () => {
  let s = draftsReducer(initialDrafts, { type: 'add', property: house('A'), link: '' })
  s = draftsReducer(s, { type: 'setText', code: 'A', text: 'แก้เอง' })
  s = draftsReducer(s, { type: 'redraft', properties: [house('A')], linkFor: p => `https://x/${p.displayId}` })
  assert.match(s.houses[0].text, /https:\/\/x\/A/)
})

test('cover image first, no duplicates', () => {
  assert.deepEqual(propertyImages({ coverImageUrl: 'c', images: ['a', 'c', { url: 'b' }] }), ['c', 'a', 'b'])
})
