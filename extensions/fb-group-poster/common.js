/* global chrome */
// Shared by the content scripts on Facebook, Instagram and TikTok (loaded first, same world).
// Waiting, pasting text and files, the SPS status bar and reporting back to the background worker.
(() => {
  if (globalThis.__sps) return

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const visible = el => Boolean(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length))

  async function waitFor(find, { timeout = 20000, interval = 400 } = {}) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      const found = find()
      if (found) return found
      await sleep(interval)
    }
    return null
  }

  const label = el => `${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`.trim()

  /** The first visible button-like element inside `root` whose label or text matches `re`. */
  function findButton(re, root = document) {
    return [...root.querySelectorAll('[role="button"], button, a[role="link"], a')]
      .find(el => visible(el) && (re.test((el.getAttribute('aria-label') || '').trim()) || re.test((el.textContent || '').trim())))
  }

  const isEnabled = el => el && el.getAttribute('aria-disabled') !== 'true' && !el.disabled

  function paste(target, dataTransfer) {
    target.focus()
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dataTransfer, bubbles: true, cancelable: true }))
  }

  /** Selects everything in a rich editor and deletes it. */
  function clearEditor(box) {
    box.focus()
    const range = document.createRange()
    range.selectNodeContents(box)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    document.execCommand('delete', false)
  }

  /** Puts text into a rich editor (Facebook, Instagram, TikTok), by paste or by typing. */
  async function insertText(box, text) {
    const sample = text.trim().slice(0, 20)
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    paste(box, dt)
    if (await waitFor(() => box.innerText.includes(sample), { timeout: 3000 })) return
    box.focus()
    document.execCommand('insertText', false, text)
    if (!(await waitFor(() => box.innerText.includes(sample), { timeout: 3000 }))) throw new Error('ใส่ข้อความในช่องโพสไม่สำเร็จ')
  }

  function toFile({ name, type, base64 }) {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new File([bytes], name, { type })
  }

  /** Instagram and TikTok reject WebP: re-encode every image as JPEG. */
  async function toJpegFiles(images) {
    return Promise.all(images.map(async (image, i) => {
      const file = toFile(image)
      if (file.type === 'image/jpeg') return file
      const bitmap = await createImageBitmap(file)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
      return new File([blob], `sps-${i + 1}.jpg`, { type: 'image/jpeg' })
    }))
  }

  /** Sets files on a file input the way a person picking them would. */
  function setFiles(input, files) {
    const dt = new DataTransfer()
    files.forEach(file => dt.items.add(file))
    input.files = dt.files
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  // ── Small status bar so the person knows this tab belongs to a job ─────────
  function banner({ actions = true } = {}) {
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%)'
    const root = host.attachShadow({ mode: 'closed' })
    root.innerHTML = `
      <style>
        .bar{display:flex;gap:8px;align-items:center;max-width:min(92vw,640px);padding:10px 12px;border-radius:12px;
          background:#0f172a;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3)}
        .msg{flex:1}
        button{min-height:44px;padding:0 14px;border:0;border-radius:8px;font:inherit;cursor:pointer;touch-action:manipulation}
        button:focus-visible{outline:2px solid #93c5fd;outline-offset:2px}
        .done{background:#16a34a;color:#fff}.skip{background:#334155;color:#fff}.stop{background:#b91c1c;color:#fff}
        [hidden]{display:none}
      </style>
      <div class="bar" role="status" aria-live="polite">
        <span class="msg">SPS: กำลังเตรียมโพส…</span>
        <button class="done" type="button" hidden>โพสแล้ว ไปต่อ</button>
        <button class="skip" type="button">ข้ามอันนี้</button>
        <button class="stop" type="button">หยุดทั้งหมด</button>
      </div>`
    if (!actions) root.querySelectorAll('button').forEach(b => b.remove())
    document.documentElement.appendChild(host)
    const msg = root.querySelector('.msg')
    const done = root.querySelector('.done')
    return {
      say: text => { msg.textContent = `SPS: ${text}` },
      showDone: show => { if (done) done.hidden = !show },
      on: (name, fn) => root.querySelector(`.${name}`)?.addEventListener('click', fn),
      remove: () => host.remove(),
    }
  }

  // Each tab reports one final result (posted / skipped / failed); "waiting_user" may come first.
  let reported = false
  function report(status, error = '') {
    if (reported && status !== 'waiting_user') return
    if (status !== 'waiting_user') reported = true
    return chrome.runtime.sendMessage({ type: 'fb:result', status, error }).catch(() => {})
  }

  /** Status bar with skip / stop wired up. */
  function taskBanner() {
    const ui = banner()
    ui.on('skip', () => { report('skipped', 'ข้ามเอง'); ui.say('ข้ามแล้ว ปิดแท็บได้เลย') })
    ui.on('stop', () => { reported = true; chrome.runtime.sendMessage({ type: 'fb:stopAll' }); ui.say('หยุดงานโพสทั้งหมดแล้ว') })
    ui.on('done', () => { report('posted'); ui.say('บันทึกว่าโพสแล้ว'); ui.showDone(false) })
    return ui
  }

  /** Asks the background worker whether this tab was opened for a job. */
  const getTask = () => chrome.runtime.sendMessage({ type: 'fb:getTask' }).catch(() => null)

  globalThis.__sps = {
    sleep, visible, waitFor, label, findButton, isEnabled, paste, clearEditor, insertText,
    toFile, toJpegFiles, setFiles, banner, taskBanner, report, getTask,
  }
})()
