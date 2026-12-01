import test from 'node:test'
import assert from 'node:assert/strict'
import { buildJob, cancelJob, nextQueuedIndex, randomDelaySec } from './job.js'

const item = { groupId: 'g1', groupName: 'บ้านชลบุรี', groupUrl: 'https://www.facebook.com/groups/123456', text: 'ขายบ้าน' }
const image = 'https://res.cloudinary.com/demo/image/upload/a.jpg'

test('builds a review job with clamped delays', () => {
  const { job, error } = buildJob({ items: [item], images: [image], delayMinSec: 5, delayMaxSec: 2 }, 1000)
  assert.equal(error, undefined)
  assert.equal(job.mode, 'review')
  assert.equal(job.delayMinSec, 30)
  assert.equal(job.delayMaxSec, 30)
  assert.equal(job.items[0].status, 'queued')
  assert.equal(job.id, 'job-1000')
})

test('rejects bad group links, image hosts and empty text', () => {
  assert.match(buildJob({ items: [{ ...item, groupUrl: 'https://evil.com/groups/1' }] }).error, /ลิงก์กลุ่ม/)
  assert.match(buildJob({ items: [{ ...item, groupUrl: 'https://www.facebook.com/groups/1?x=1' }] }).error, /ลิงก์กลุ่ม/)
  assert.match(buildJob({ items: [item], images: ['https://example.com/a.jpg'] }).error, /รูป/)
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
