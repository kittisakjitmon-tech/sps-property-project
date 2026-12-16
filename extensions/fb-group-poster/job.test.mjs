import test from 'node:test'
import assert from 'node:assert/strict'
import { INSTAGRAM_URL, TIKTOK_URL, blockJob, buildJob, buildTrackPlan, cancelJob, isPageUrl, nextQueuedIndex, pageComposerUrl, randomDelaySec } from './job.js'

const item = { groupId: 'g1', groupName: 'บ้านชลบุรี', groupUrl: 'https://www.facebook.com/groups/123456', text: 'ขายบ้าน' }
const image = 'https://res.cloudinary.com/demo/image/upload/a.jpg'

test('builds a review job with clamped delays', () => {
  const { job, error } = buildJob({ items: [item], images: [image], delayMinSec: 5, delayMaxSec: 2 }, 1000)
  assert.equal(error, undefined)
  assert.equal(job.mode, 'review')
  assert.equal(job.delayMinSec, 30)
  assert.equal(job.delayMaxSec, 30)
  assert.equal(job.items[0].status, 'queued')
  assert.deepEqual(job.items[0].images, [image])
  assert.equal(job.id, 'job-1000')
})

test('each item keeps its own house and images', () => {
  const other = 'https://res.cloudinary.com/demo/image/upload/b.jpg'
  const { job } = buildJob({
    images: [image],
    items: [{ ...item, propertyCode: 'SPS-A', images: [other] }, { ...item, propertyCode: 'SPS-B' }],
  })
  assert.deepEqual(job.items.map(i => [i.propertyCode, i.images]), [['SPS-A', [other]], ['SPS-B', [image]]])
})

test('rejects bad group links, image hosts and empty text', () => {
  assert.match(buildJob({ items: [{ ...item, groupUrl: 'https://evil.com/groups/1' }] }).error, /ลิงก์กลุ่ม/)
  assert.match(buildJob({ items: [{ ...item, groupUrl: 'https://www.facebook.com/groups/1?x=1' }] }).error, /ลิงก์กลุ่ม/)
  assert.match(buildJob({ items: [item], images: ['https://example.com/a.jpg'] }).error, /รูป/)
  assert.match(buildJob({ items: [{ ...item, images: ['https://example.com/a.jpg'] }] }).error, /รูป/)
  assert.match(buildJob({ items: [{ ...item, text: '  ' }] }).error, /ว่าง/)
  assert.match(buildJob({ items: [] }).error, /เลือกกลุ่ม/)
})

test('auto mode, queue order and cancel', () => {
  const { job } = buildJob({ mode: 'auto', items: [item, { ...item, groupUrl: 'https://web.facebook.com/groups/my.group/' }], delayMinSec: 60, delayMaxSec: 120 })
  assert.equal(job.mode, 'auto')
  assert.equal(nextQueuedIndex(job), 0)
  const posted = { ...job, items: [{ ...job.items[0], status: 'posted' }, job.items[1]] }
  assert.equal(nextQueuedIndex(posted), 1)
  assert.equal(randomDelaySec(job, () => 0.5), 90)
  const cancelled = cancelJob(posted)
  assert.deepEqual(cancelled.items.map(i => i.status), ['posted', 'cancelled'])
  assert.equal(cancelled.state, 'cancelled')
})

test('track plan groups recent posts by group and drops bad or old ones', () => {
  const now = 10 * 86400000
  const { groups } = buildTrackPlan([
    { key: 'a', groupUrl: 'https://www.facebook.com/groups/1/', code: 'SPS-A', postedAt: now - 86400000 },
    { key: 'b', groupUrl: 'https://www.facebook.com/groups/1', code: 'SPS-B', postedAt: now },
    { key: 'c', groupUrl: 'https://www.facebook.com/groups/2', code: 'SPS-A', postedAt: now - 9 * 86400000 },
    { key: 'd', groupUrl: 'https://evil.com/groups/3', code: 'SPS-A', postedAt: now },
    { key: 'e', groupUrl: 'https://www.facebook.com/groups/4', code: '', postedAt: now },
  ], now)
  assert.deepEqual(groups, [{ groupUrl: 'https://www.facebook.com/groups/1', posts: [
    { key: 'a', code: 'SPS-A', postedAt: now - 86400000 },
    { key: 'b', code: 'SPS-B', postedAt: now },
  ] }])
  assert.match(buildTrackPlan(null).error, /ไม่มี/)
})

test('page, Instagram and TikTok items', () => {
  const page = { channel: 'fb_page', url: pageComposerUrl('1407237429129851'), text: 'ขายบ้าน' }
  const ig = { channel: 'instagram', url: INSTAGRAM_URL, text: 'ขายบ้าน', images: [image] }
  const tt = { channel: 'tiktok', url: TIKTOK_URL, text: 'ขายบ้าน', images: [image] }
  const { job, error } = buildJob({ items: [item, page, ig, tt] })
  assert.equal(error, undefined)
  assert.deepEqual(job.items.map(i => [i.channel, i.groupUrl]), [
    ['fb_group', item.groupUrl], ['fb_page', ''], ['instagram', ''], ['tiktok', ''],
  ])
  assert.equal(job.items[1].url, page.url)
  assert.equal(job.items[2].groupName, 'Instagram')
  assert.match(buildJob({ items: [{ ...ig, images: [] }] }).error, /Instagram ต้องมีรูป/)
  assert.match(buildJob({ items: [{ ...ig, text: 'ก'.repeat(2201) }] }).error, /2200/)
  assert.match(buildJob({ items: [{ ...tt, url: 'https://evil.com/' }] }).error, /TikTok/)
  assert.match(buildJob({ items: [{ ...page, url: 'https://www.facebook.com/spsproperty' }] }).error, /Page ID/)
  assert.match(buildJob({ items: [{ ...item, channel: 'x' }] }).error, /ช่องทาง/)
  assert.equal(isPageUrl('https://business.facebook.com/latest/composer?asset_id=1407237429129851'), true)
  assert.equal(isPageUrl('https://business.facebook.com/latest/composer?asset_id=abc'), false)
  assert.equal(isPageUrl('https://evil.com/latest/composer?asset_id=1407237429129851'), false)
})

test('blockJob fails the blocked post and cancels the rest of the run', () => {
  const job = { id: 'j1', state: 'running', nextAt: 5, items: [
    { status: 'posted' }, { status: 'filling' }, { status: 'queued' }, { status: 'queued' },
  ] }
  const out = blockJob(job, 1, 'Facebook จำกัดบัญชี', 1000)
  assert.equal(out.state, 'blocked')
  assert.equal(out.nextAt, null)
  assert.equal(out.blockedReason, 'Facebook จำกัดบัญชี')
  assert.deepEqual(out.items.map(i => i.status), ['posted', 'failed', 'cancelled', 'cancelled'])
  assert.equal(out.items[1].error, 'Facebook จำกัดบัญชี')
  assert.equal(out.items[1].finishedAt, 1000)
  assert.equal(nextQueuedIndex(out), -1)
})
