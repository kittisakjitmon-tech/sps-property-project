/* global chrome */
// Runs on facebook.com (after common.js). Does nothing unless the background worker opened this
// tab for a posting job. Then it opens the composer of the group or Page, pastes the text and
// images, and either waits for the person to press "โพสต์" (review mode) or presses it (auto mode).
(() => {
  if (window.__spsFbPoster) return
  window.__spsFbPoster = true

  const { sleep, visible, waitFor, findButton, isEnabled, paste, clearEditor, insertText, toFile, setFiles, banner, taskBanner, report, getTask } = globalThis.__sps

  // Facebook changes class names often; match on roles and visible words (Thai and English).
  const TRIGGER = /เขียนอะไรสักหน่อย|สร้างโพสต์สาธารณะ|คุณคิดอะไรอยู่|Write something|Create a public post|What's on your mind/i
  const POST_LABEL = /^(โพสต์|Post)$/i
  const PHOTO_LABEL = /รูปภาพ\/วิดีโอ|Photo\/video/i

  function findTrigger() {
    return [...document.querySelectorAll('[role="button"]')].find(el => visible(el) && TRIGGER.test(el.textContent || ''))
  }

  // Buy-and-sell groups open on their "ซื้อและขาย" tab, which only has "ขายสินค้า" (a sale listing).
  // Ordinary posts go on their "การสนทนา" tab (/buy_sell_discussion), which has the usual post box.
  const SELL = /^(ขายสินค้า|ขายของ|ลงขายสินค้า|Sell something|Sell)$/i
  const sellButton = () => [...document.querySelectorAll('[role="button"]')].find(el => visible(el) && SELL.test((el.innerText || '').trim()))
  const discussionTab = () => [...document.querySelectorAll('a[href*="/buy_sell_discussion"]')].find(visible)
  const NO_POST_BOX = 'ไม่พบช่องเขียนโพส ตรวจว่า Facebook ใช้โปรไฟล์ส่วนตัวที่เข้าร่วมกลุ่มนี้ (ไม่ได้สลับเป็นเพจ) และกลุ่มเปิดให้โพส'

  /** The group's "write something" button, switching a buy-and-sell group to its discussion tab first. */
  async function findGroupTrigger(ui) {
    const first = await waitFor(() => findTrigger() || (sellButton() ? 'sell' : null), { timeout: 25000 })
    if (first && first !== 'sell') return first
    // Some ordinary groups show "ขายสินค้า" next to the usual box; give that box a moment to appear.
    const late = first === 'sell' && !discussionTab() ? await waitFor(findTrigger, { timeout: 4000 }) : null
    if (late) return late
    const tab = discussionTab()
    if (tab) {
      ui.say('กลุ่มซื้อขาย: ไปโพสที่แท็บการสนทนา…')
      tab.click() // Facebook switches tabs in place, so this script and its task stay alive.
      const trigger = await waitFor(findTrigger, { timeout: 20000 })
      if (trigger) return trigger
    }
    if (first === 'sell') throw new Error('กลุ่มซื้อขายนี้ปิดแท็บการสนทนา โพสได้แค่แบบ "ขายสินค้า" ซึ่งระบบยังไม่รองรับ เอากลุ่มนี้ออกจากรายชื่อได้')
    throw new Error(NO_POST_BOX)
  }

  // Facebook's account-wide limits, not one group's rules ("you can't post in this group" is left out).
  // Seeing one means more posts would only make the block longer, so the whole run stops.
  const BLOCKED = /ถูกบล็อกชั่วคราว|ถูกจำกัดชั่วคราว|จำกัดความถี่|ไม่สามารถ(?:โพสต์?|ใช้ฟีเจอร์นี้)ได้ในขณะนี้|ใช้ฟีเจอร์นี้ในทางที่ผิด|ใช้ฟีเจอร์นี้เร็วเกินไป|บัญชีของคุณถูกล็อก|ยืนยันว่าเป็นคุณ|temporarily (?:blocked|restricted)|limit how often|can['’]?t (?:post|use this feature) right now|misusing (?:this|a) feature|going too fast|account (?:has been|is) locked|confirm (?:it['’]?s you|your identity)/i

  /** Why Facebook is stopping this account from posting, or '' when nothing says so. */
  function blockedReason() {
    if (/^\/(?:checkpoint|login)\b/.test(location.pathname)) return 'Facebook ให้ยืนยันตัวตนหรือล็อกอินใหม่'
    for (const el of document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="alert"]')) {
      if (!visible(el)) continue
      const hit = (el.innerText || '').match(BLOCKED)
      if (hit) return `Facebook จำกัดบัญชี ("${hit[0]}")`
    }
    return ''
  }

  /** Reports a failed post; a Facebook block stops the rest of the run too. */
  function fail(ui, error) {
    const blocked = blockedReason()
    if (blocked) {
      report('blocked', `${blocked} จึงหยุดโพสที่เหลือทั้งหมด ควรพักโพสอย่างน้อย 24 ชั่วโมง`)
      ui.say(`หยุดทั้งรอบ: ${blocked} เปิด Facebook ดูว่ามีให้ยืนยันอะไรไหม แล้วพักการโพสไว้ก่อน`)
      return
    }
    report('failed', error.message)
    ui.say(`ไม่สำเร็จ: ${error.message}`)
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

  // Letters and digits only, so line breaks, spaces and emoji don't count when comparing texts.
  const bare = value => String(value || '').replace(/[^\p{L}\p{M}\p{N}]/gu, '')
  // True when the end of the post (the house code line) is in the editor too, not just the start.
  const hasWholeText = (box, text) => {
    const tail = bare(text).slice(-15)
    return !tail || bare(box.innerText).includes(tail)
  }

  /** Puts the post text in the editor and makes sure none of it was dropped (Facebook sometimes keeps only part of a paste). */
  async function putText(box, text) {
    await insertText(box, text)
    if (await waitFor(() => hasWholeText(box, text), { timeout: 3000 })) return
    clearEditor(box)
    await sleep(500)
    box.focus()
    document.execCommand('insertText', false, text)
    if (!(await waitFor(() => hasWholeText(box, text), { timeout: 3000 }))) throw new Error('ข้อความเข้าไปไม่ครบ (ท้ายโพสหาย) จึงไม่ได้โพส')
  }

  // ── Page posts: Meta Business Suite composer (posts as the Page from the personal profile) ──
  const ADD_MEDIA = /^(เพิ่มรูปภาพ\/วิดีโอ|Add photo\/video|Add photos?\/videos?)$/i
  const UPLOAD_FROM_COMPUTER = /อัปโหลดจาก(เดสก์ท็อป|คอมพิวเตอร์)|Upload from (desktop|computer)/i
  const PUBLISH = /^(เผยแพร่|Publish)$/i
  const PUBLISHED = /เผยแพร่โพสต์(ของคุณ)?แล้ว|โพสต์ของคุณ(ได้รับการ)?เผยแพร่แล้ว|(post|it) (was|has been) published|Your post is (live|published)/i

  const pageEditor = () => [...document.querySelectorAll('[contenteditable="true"][role="combobox"], [contenteditable="true"][role="textbox"]')].find(visible)
  const imageInput = () => [...document.querySelectorAll('input[type="file"]')].find(input => !input.accept || /image/.test(input.accept))
  const mediaCount = () => document.querySelectorAll('img[src^="blob:"], img[src*="scontent"][alt=""], [aria-label*="ลบรูป"], [aria-label*="Remove photo"]').length

  async function runPage(task, ui) {
    ui.say(`${task.propertyCode ? `${task.propertyCode} → ` : ''}เปิดหน้าสร้างโพสของเพจ ${task.groupName}…`)
    const box = await waitFor(pageEditor, { timeout: 40000 })
    if (!box) throw new Error('ไม่พบช่องเขียนโพสใน Meta Business Suite (บัญชีนี้เป็นผู้ดูแลเพจหรือยัง?)')
    await sleep(1500)
    ui.say('ใส่ข้อความ…')
    await putText(box, task.text)

    if (task.images.length) {
      ui.say(`แนบรูป ${task.images.length} รูป…`)
      const before = mediaCount()
      let input = imageInput()
      if (!input) {
        findButton(ADD_MEDIA)?.click()
        input = await waitFor(imageInput, { timeout: 4000 })
      }
      if (!input) {
        // A menu ("upload from desktop" / "from the Page's photos") may come first.
        findButton(UPLOAD_FROM_COMPUTER)?.click()
        input = await waitFor(imageInput, { timeout: 6000 })
      }
      if (!input) throw new Error('แนบรูปไม่สำเร็จ (ไม่พบช่องแนบรูปใน Business Suite)')
      setFiles(input, task.images.map(toFile))
      await waitFor(() => mediaCount() > before, { timeout: 15000, interval: 800 })
      // Uploads finish in the background: give each photo a moment.
      await sleep(3000 + task.images.length * 1500)
    }

    const publish = await waitFor(() => { const b = findButton(PUBLISH); return isEnabled(b) ? b : null }, { timeout: 120000, interval: 1000 })
    if (!publish) throw new Error('ปุ่มเผยแพร่ไม่พร้อม (รูปอัปโหลดไม่เสร็จ?)')
    if (!box.innerText.includes(task.text.trim().slice(0, 20)) || !hasWholeText(box, task.text)) throw new Error('ข้อความหายจากช่องโพส ลองใหม่อีกครั้ง')

    const done = () => PUBLISHED.test(document.body.innerText) || !location.pathname.includes('/composer') || !box.isConnected
    if (task.mode === 'auto') {
      await sleep(1000 + Math.random() * 2000)
      ui.say('กดเผยแพร่…')
      publish.click()
      if (!(await waitFor(() => done() || blockedReason(), { timeout: 120000, interval: 1000 }))) throw new Error('กดเผยแพร่แล้วไม่เห็นว่าโพสสำเร็จ ตรวจในเพจอีกครั้ง')
      if (blockedReason()) throw new Error('Facebook จำกัดบัญชี')
      report('posted')
      ui.say('โพสแล้ว แท็บนี้จะปิดเอง')
      return
    }
    report('waiting_user')
    ui.say('ตรวจข้อความและรูป แล้วกด "เผยแพร่" เอง')
    ui.showDone(true)
    if (await waitFor(done, { timeout: 30 * 60 * 1000, interval: 1000 })) {
      report('posted')
      ui.say('โพสแล้ว ปิดแท็บนี้ได้เลย')
      ui.showDone(false)
    }
  }

  async function run(task) {
    const ui = taskBanner()
    if (task.channel === 'fb_page') {
      try {
        await runPage(task, ui)
      } catch (error) {
        fail(ui, error)
      }
      return
    }

    try {
      ui.say(`${task.propertyCode ? `${task.propertyCode} → ` : ''}เปิดช่องโพสในกลุ่ม ${task.groupName}…`)
      if (blockedReason()) throw new Error('Facebook จำกัดบัญชี')
      const trigger = await findGroupTrigger(ui)
      trigger.click()
      const composer = await waitFor(findComposer, { timeout: 15000 })
      if (!composer) throw new Error('เปิดหน้าต่างเขียนโพสไม่สำเร็จ')
      const { dialog, box } = composer

      ui.say('ใส่ข้อความ…')
      await putText(box, task.text)
      if (task.images.length) {
        ui.say(`แนบรูป ${task.images.length} รูป…`)
        await attachImages(dialog, box, task.images)
      }

      // Wait for uploads: the Post button stays disabled until they finish.
      await sleep(1500)
      const postButton = await waitFor(() => { const b = findPostButton(dialog); return isEnabled(b) ? b : null }, { timeout: 90000, interval: 800 })
      if (!postButton) throw new Error('ปุ่มโพสต์ไม่พร้อม (รูปอัปโหลดไม่เสร็จ?)')
      if (!hasWholeText(box, task.text)) throw new Error('ข้อความหายจากช่องโพส (ท้ายโพสไม่ครบ) จึงไม่ได้โพส')

      const closed = () => !dialog.isConnected || !visible(box)
      if (task.mode === 'auto') {
        await sleep(1000 + Math.random() * 2000)
        ui.say('กดโพสต์…')
        postButton.click()
        if (!(await waitFor(() => closed() || blockedReason(), { timeout: 60000, interval: 800 }))) throw new Error('กดโพสต์แล้วหน้าต่างไม่ปิด (อาจติดการตรวจสอบของ Facebook)')
        // Facebook sometimes closes the composer and only then says the account can't post.
        if (!blockedReason()) await sleep(2500)
        if (blockedReason()) throw new Error('Facebook จำกัดบัญชี')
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
      fail(ui, error)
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

  const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
  const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
  const TIME_TH = new RegExp(`(\\d{1,2})\\s+(${MONTHS_TH.join('|')})\\s+(\\d{4})\\s+เวลา\\s+(\\d{1,2}):(\\d{2})`)
  const TIME_EN = new RegExp(`(${MONTHS_EN.join('|')})\\s+(\\d{1,2}),\\s+(\\d{4})\\s+at\\s+(\\d{1,2}):(\\d{2})\\s*([AP]M)?`, 'i')

  /** When a post was made, from the full date Facebook puts next to "4 วัน" (local time, in ms), or 0. */
  function postedTime(text) {
    let m = text.match(TIME_TH)
    if (m) {
      const year = Number(m[3]) > 2400 ? Number(m[3]) - 543 : Number(m[3])
      return new Date(year, MONTHS_TH.indexOf(m[2]), Number(m[1]), Number(m[4]), Number(m[5])).getTime()
    }
    m = text.match(TIME_EN)
    if (m) {
      let hour = Number(m[4])
      if (m[6]) hour = (hour % 12) + (m[6].toUpperCase() === 'PM' ? 12 : 0)
      return new Date(Number(m[3]), MONTHS_EN.indexOf(m[1].toLowerCase()), Number(m[2]), hour, Number(m[5])).getTime()
    }
    return 0
  }

  const SEE_MORE = /^(ดูเพิ่มเติม|See more)$/i
  const NO_POSTS = /ไม่มีโพสต์|No posts|ยังไม่มีเนื้อหา|nothing to show/i
  const topPosts = () => [...document.querySelectorAll('[aria-posinset], [role="article"]')].filter(el => !el.parentElement?.closest('[aria-posinset], [role="article"]'))

  // Facebook shows only the first line of each post; the house code is on the last line.
  async function expand(post) {
    const more = [...post.querySelectorAll('[role="button"]')].find(el => el.tagName !== 'A' && SEE_MORE.test((el.innerText || '').trim()))
    if (!more) return
    more.click()
    await waitFor(() => !more.isConnected || !SEE_MORE.test((more.innerText || '').trim()), { timeout: 2000, interval: 200 })
  }

  function readCard(post) {
    const text = post.innerText
    const message = post.querySelector('[data-ad-preview="message"], [data-ad-comet-preview="message"]')?.innerText || ''
    const counts = message ? text.replace(message, '') : text
    return {
      text,
      codes: text.match(/SPS-[A-Z0-9-]+/g) || [],
      at: postedTime(text),
      postUrl: postUrlIn(post),
      reactions: reactionsOf(post),
      comments: countNear(counts, 'ความคิดเห็น|comments?'),
      shares: countNear(counts, 'การแชร์|แชร์|shares?'),
    }
  }

  const BIG = Number.MAX_SAFE_INTEGER
  const gap = (card, post) => (card.at && post.postedAt ? Math.abs(card.at - post.postedAt) : BIG)

  /**
   * Pairs our history rows ({ key, code, postedAt }) with the posts read off the page.
   * First by house code (the closest in time when a house was posted there more than once),
   * then, for a post whose text lost its code, by posting time within 10 minutes.
   */
  function matchPosts(posts, cards) {
    const used = new Set()
    const found = {}
    const take = (post, card) => {
      used.add(card)
      const { postUrl, reactions, comments, shares } = card
      found[post.key] = { postUrl, reactions, comments, shares }
    }
    for (const post of posts) {
      const hits = cards.filter(card => !used.has(card) && card.text.includes(post.code))
      if (hits.length) take(post, hits.sort((a, b) => gap(a, post) - gap(b, post))[0])
    }
    for (const post of posts) {
      if (found[post.key] || !post.postedAt) continue
      const near = cards
        .filter(card => !used.has(card) && card.codes.every(code => code === post.code) && gap(card, post) <= 10 * 60000)
        .sort((a, b) => gap(a, post) - gap(b, post))[0]
      if (near) take(post, near)
    }
    return found
  }

  // On a group's "your content" page: finds our posts and how each is doing. Facebook empties
  // posts that scroll out of view, so each one is opened up and read while it is on screen.
  async function readContent(posts) {
    await waitFor(() => topPosts().length || NO_POSTS.test(document.body.innerText), { timeout: 20000 })
    const read = new Set()
    const cards = []
    let idle = 0
    for (let round = 0; round < 30 && idle < 3; round++) {
      let fresh = 0
      for (const post of topPosts()) {
        if (read.has(post) || !post.innerText.trim()) continue
        await expand(post)
        read.add(post)
        cards.push(readCard(post))
        fresh++
      }
      if (posts.every(p => cards.some(card => card.text.includes(p.code)))) break
      idle = fresh ? 0 : idle + 1
      scrollDown()
      await sleep(1200)
    }
    return { found: matchPosts(posts, cards) }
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
        : request.what === 'content' ? await readContent(request.posts || [])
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
