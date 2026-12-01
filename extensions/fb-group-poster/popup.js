/* global chrome */
const LABELS = {
  queued: 'รอคิว', opening: 'กำลังเปิด…', filling: 'กำลังกรอก…', waiting_user: 'รอกดโพสต์',
  posted: 'โพสแล้ว', skipped: 'ข้าม', failed: 'ไม่สำเร็จ', cancelled: 'ยกเลิก',
}

function render(job) {
  const summary = document.getElementById('summary')
  const list = document.getElementById('items')
  const stop = document.getElementById('stop')
  list.replaceChildren()
  if (!job) return
  const active = job.state === 'running' || job.state === 'waiting'
  const posted = job.items.filter(item => item.status === 'posted').length
  const next = job.state === 'waiting' && job.nextAt ? ` · กลุ่มถัดไป ${new Date(job.nextAt).toLocaleTimeString('th-TH')}` : ''
  summary.textContent = `${active ? 'กำลังทำงาน' : 'งานล่าสุด'}: โพสแล้ว ${posted}/${job.items.length}${next}`
  for (const item of job.items) {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = item.propertyCode ? `${item.propertyCode} → ${item.groupName}` : item.groupName
    const status = document.createElement('span')
    status.className = 'muted'
    status.textContent = LABELS[item.status] || item.status
    if (item.error) status.title = item.error
    li.append(name, status)
    list.append(li)
  }
  stop.hidden = !active
}

const load = async () => render((await chrome.storage.local.get('job')).job || null)
document.getElementById('stop').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'fb:stopAll' }))
chrome.storage.onChanged.addListener(changes => { if (changes.job) render(changes.job.newValue || null) })
load()
