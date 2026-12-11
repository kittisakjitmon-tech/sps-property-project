/* global chrome */
// Runs on facebook.com (after common.js). Does nothing unless the background worker opened this
// tab for a posting job. Then it opens the composer of the group or Page, pastes the text and
// images, and either waits for the person to press "โพสต์" (review mode) or presses it (auto mode).
(() => {
  if (window.__spsFbPoster) return
  window.__spsFbPoster = true

  const { sleep, visible, waitFor, isEnabled, paste, insertText, toFile, banner, taskBanner, report, getTask } = globalThis.__sps

  // Facebook changes class names often; match on roles and visible words (Thai and English).
  const TRIGGER = /เขียนอะไรสักหน่อย|สร้างโพสต์สาธารณะ|คุณคิดอะไรอยู่|Write something|Create a public post|What's on your mind/i
  const POST_LABEL = /^(โพสต์|Post)$/i
  const PHOTO_LABEL = /รูปภาพ\/วิดีโอ|Photo\/video/i

  function findTrigger() {
    return [...document.querySelectorAll('[role="button"]')].find(el => visible(el) && TRIGGER.test(el.textContent || ''))
  }

  function findComposer() {
    for (const dialog of document.querySelectorAll('[role="dialog"]')) {
      const box = dialog.querySelector('[contenteditable="true"][role="textbox"]')
      if (box && visible(box)) return { dialog, box }
    }
    return null
  }

  function findPostButton(dialog) {
    const buttons = [...dialog.querySelectorAll('[role="button"], button')].filter(visible)
    return buttons.find(el => POST_LABEL.test((el.getAttribute('aria-label') || '').trim()))
      || buttons.find(el => POST_LABEL.test((el.textContent || '').trim()))
  }

  const previewCount = dialog => dialog.querySelectorAll('img[src^="blob:"], img[src^="data:"]').length

  async function attachImages(dialog, box, images) {
    if (!images.length) return
    const files = images.map(toFile)
    const before = previewCount(dialog)
    const dt = new DataTransfer()
    files.forEach(file => dt.items.add(file))
    paste(box, dt)
    if (await waitFor(() => previewCount(dialog) > before, { timeout: 6000 })) return

    // Fallback: the composer's hidden file input (shown after "รูปภาพ/วิดีโอ").
    let input = dialog.querySelector('input[type="file"][accept*="image"]')
    if (!input) {
      const photoButton = [...dialog.querySelectorAll('[role="button"]')].find(el => PHOTO_LABEL.test(el.getAttribute('aria-label') || el.textContent || ''))
      photoButton?.click()
      input = await waitFor(() => dialog.querySelector('input[type="file"][accept*="image"]'), { timeout: 4000 })
    }
    if (!input) throw new Error('แนบรูปไม่สำเร็จ (ไม่พบช่องแนบรูป)')
    const dt2 = new DataTransfer()
    files.forEach(file => dt2.items.add(file))
    input.files = dt2.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    if (!(await waitFor(() => previewCount(dialog) > before, { timeout: 8000 }))) throw new Error('แนบรูปไม่สำเร็จ')
  }

  async function run(task) {
    const ui = taskBanner()
    const onPage = task.channel === 'fb_page'

    try {
      ui.say(`${task.propertyCode ? `${task.propertyCode} → ` : ''}เปิดช่องโพสใน${onPage ? 'เพจ' : 'กลุ่ม'} ${task.groupName}…`)
      const trigger = await waitFor(findTrigger, { timeout: 25000 })
      if (!trigger) {
        throw new Error(onPage
          ? 'ไม่พบช่องเขียนโพสบนเพจ (สลับ Facebook เป็นโปรไฟล์ของเพจก่อน แล้วลองใหม่)'
          : 'ไม่พบช่องเขียนโพส (ยังไม่ได้เข้าร่วมกลุ่ม หรือกลุ่มปิดการโพส?)')
      }
      trigger.click()
      const composer = await waitFor(findComposer, { timeout: 15000 })
      if (!composer) throw new Error('เปิดหน้าต่างเขียนโพสไม่สำเร็จ')
      const { dialog, box } = composer

      ui.say('ใส่ข้อความ…')
      await insertText(box, task.text)
      if (task.images.length) {
        ui.say(`แนบรูป ${task.images.length} รูป…`)
        await attachImages(dialog, box, task.images)
      }

      // Wait for uploads: the Post button stays disabled until they finish.
      await sleep(1500)
      const postButton = await waitFor(() => { const b = findPostButton(dialog); return isEnabled(b) ? b : null }, { timeout: 90000, interval: 800 })
      if (!postButton) throw new Error('ปุ่มโพสต์ไม่พร้อม (รูปอัปโหลดไม่เสร็จ?)')

      const closed = () => !dialog.isConnected || !visible(box)
      if (task.mode === 'auto') {
        await sleep(1000 + Math.random() * 2000)
        ui.say('กดโพสต์…')
        postButton.click()
        if (!(await waitFor(closed, { timeout: 60000, interval: 800 }))) throw new Error('กดโพสต์แล้วหน้าต่างไม่ปิด (อาจติดการตรวจสอบของ Facebook)')
        report('posted')
        ui.say('โพสแล้ว แท็บนี้จะปิดเอง')
        return
      }

      // Review mode: the person checks the post and presses "โพสต์" themself.
      report('waiting_user')
      ui.say('ตรวจข้อความและรูป แล้วกด "โพสต์" เอง')
      ui.showDone(true)
      let clickedPost = false
      document.addEventListener('click', event => {
        if (event.target instanceof Element && event.target.closest('[role="button"], button') === findPostButton(dialog)) clickedPost = true
      }, true)
      await waitFor(() => clickedPost && closed(), { timeout: 30 * 60 * 1000, interval: 1000 })
      if (clickedPost) {
        report('posted')
        ui.say('โพสแล้ว ปิดแท็บนี้ได้เลย')
        ui.showDone(false)
      }
    } catch (error) {
      report('failed', error.message)
      ui.say(`ไม่สำเร็จ: ${error.message}`)
    }
  }

  // ── Reading (joined groups, post status, comments) ─────────────────────────
  // Facebook shows counts in different words and units: "1.2K", "1.2 พัน", "3 ความคิดเห็น".
  function parseCount(raw) {
    const m = String(raw || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(K|พัน|M|ล้าน)?/i)
    if (!m) return null
    const unit = (m[2] || '').toLowerCase()
    const mult = unit === 'k' || unit === 'พัน' ? 1000 : unit === 'm' || unit === 'ล้าน' ? 1000000 : 1
    return Math.round(Number(m[1]) * mult)
  }

  function countNear(text, words) {
    const re = new RegExp(`([\\d.,]+\\s*(?:K|M|พัน|ล้าน)?)\\s*(?:${words})|(?:${words})\\s*([\\d.,]+\\s*(?:K|M|พัน|ล้าน)?)`, 'i')
    const m = text.match(re)
    return m ? parseCount(m[1] || m[2]) : null
  }

  function reactionsOf(root) {
    for (const el of root.querySelectorAll('[aria-label]')) {
      const label = el.getAttribute('aria-label') || ''
      const m = label.match(/(?:ความรู้สึกทั้งหมด|All reactions|reactions?)\s*:?\s*([\d.,]+\s*(?:K|M|พัน|ล้าน)?)/i)
      if (m) return parseCount(m[1])
    }
    return null
  }

  const SKIP_GROUP_IDS = new Set(['joins', 'feed', 'discover', 'create', 'notifications', 'search', 'category', 'your_groups', 'pending', 'invites', 'membership_questions'])

  function groupLinks(root = document) {
    const found = new Map()
    for (const a of root.querySelectorAll('a[href*="/groups/"]')) {
      let url
      try { url = new URL(a.href, location.origin) } catch { continue }
      const m = url.pathname.match(/^\/groups\/([A-Za-z0-9._-]+)\/?$/)
      if (!m || SKIP_GROUP_IDS.has(m[1])) continue
      const name = (a.innerText || a.getAttribute('aria-label') || '').trim().split('\n')[0]
      if (!name || /^(ดูกลุ่ม|View group|เข้าร่วมกลุ่ม|Join group)$/i.test(name)) {
        if (!found.has(m[1])) found.set(m[1], '')
        continue
      }
      if ((found.get(m[1]) || '').length < name.length) found.set(m[1], name)
    }
    return found
  }

  function heartbeat() {
    const timer = setInterval(() => chrome.runtime.sendMessage({ type: 'fb:heartbeat' }).catch(() => {}), 10000)
    return () => clearInterval(timer)
  }

  function scrollDown() {
    window.scrollTo(0, document.documentElement.scrollHeight)
    const main = document.querySelector('[role="main"]')
    if (main && main.scrollHeight > main.clientHeight) main.scrollTop = main.scrollHeight
  }

  async function readJoins(ui) {
    await waitFor(() => groupLinks().size > 0, { timeout: 20000 })
    let groups = groupLinks()
    let still = 0
    for (let round = 0; round < 80 && still < 3 && groups.size < 500; round++) {
      scrollDown()
      await sleep(1500)
      const next = groupLinks()
      still = next.size > groups.size ? 0 : still + 1
      groups = next
      ui.say(`พบ ${groups.size} กลุ่ม…`)
    }
    return { groups: [...groups].map(([id, name]) => ({ url: `https://www.facebook.com/groups/${id}`, name: name || id })) }
  }

  function postUrlIn(root) {
    for (const a of root.querySelectorAll('a[href*="/groups/"]')) {
      const m = a.href.match(/\/groups\/([^/?#]+)\/(?:posts|permalink)\/(\d+)/)
      if (m) return `https://www.facebook.com/groups/${m[1]}/posts/${m[2]}`
    }
    return ''
  }

  // On a group's "your content" page: which of our house codes appear, and how each post is doing.
  async function readContent(codes) {
    await waitFor(() => document.querySelector('[role="article"], [aria-posinset]') || /ไม่มีโพสต์|No posts|ยังไม่มีเนื้อหา|nothing to show/i.test(document.body.innerText), { timeout: 20000 })
    for (let i = 0; i < 3; i++) { scrollDown(); await sleep(1200) }
    const found = {}
    const posts = [...document.querySelectorAll('[aria-posinset], [role="article"]')].filter(el => !el.parentElement?.closest('[aria-posinset], [role="article"]'))
    for (const code of codes) {
      const post = posts.find(el => el.innerText.includes(code))
      if (!post) continue
      const text = post.innerText
      found[code] = {
        postUrl: postUrlIn(post),
        reactions: reactionsOf(post),
        comments: countNear(text, 'ความคิดเห็น|comments?'),
        shares: countNear(text, 'การแชร์|แชร์|shares?'),
      }
    }
    return { found }
  }

  // On a post page: the latest comments (author and text) for the team to follow up.
  async function readPost() {
    await waitFor(() => document.querySelector('[role="article"]'), { timeout: 20000 })
    await sleep(1500)
    const comments = []
    for (const el of document.querySelectorAll('[role="article"][aria-label]')) {
      const label = el.getAttribute('aria-label') || ''
      const m = label.match(/^(?:ความคิดเห็นโดย|ตอบกลับโดย|Comment by|Reply by)\s+(.+?)(?:\s+(?:\d+\s*\S+\s*ที่แล้ว|\d+\s*\w+\s*ago|เมื่อ.*))?$/i)
      if (!m) continue
      const textEl = el.querySelector('div[dir="auto"]')
      const text = (textEl?.innerText || '').trim()
      if (text) comments.push({ author: m[1].trim(), text: text.slice(0, 300) })
      if (comments.length >= 20) break
    }
    return { comments }
  }

  async function read(request) {
    const ui = banner({ actions: false })
    const stop = heartbeat()
    try {
      ui.say(request.what === 'joins' ? 'กำลังรวบรวมรายชื่อกลุ่ม…' : 'กำลังตรวจสถานะโพส…')
      const data = request.what === 'joins' ? await readJoins(ui)
        : request.what === 'content' ? await readContent(request.codes || [])
          : await readPost()
      await chrome.runtime.sendMessage({ type: 'fb:readResult', data })
    } catch (error) {
      await chrome.runtime.sendMessage({ type: 'fb:readResult', error: error.message }).catch(() => {})
    } finally {
      stop()
    }
  }

  getTask().then(response => {
    if (response?.task) run(response.task)
    else if (response?.read) read(response.read)
  })
})()
