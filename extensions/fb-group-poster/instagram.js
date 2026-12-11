// Runs on instagram.com (after common.js). Does nothing unless the background worker opened this
// tab for a posting job. Then it opens "Create → Post", picks the photos, skips crop and filters,
// writes the caption and shares (auto mode) or waits for the person to press "Share" (review mode).
(() => {
  if (window.__spsIgPoster) return
  window.__spsIgPoster = true

  const { sleep, visible, waitFor, findButton, isEnabled, insertText, toJpegFiles, setFiles, taskBanner, report, getTask } = globalThis.__sps

  // Instagram changes class names often; match on labels and visible words (Thai and English).
  const CREATE = /^(Create|New post|สร้าง|โพสต์ใหม่)$/i
  const POST_MENU = /^(Post|โพสต์)$/i
  const NEXT = /^(Next|ถัดไป)$/i
  const SHARE = /^(Share|แชร์)$/i
  const NOT_NOW = /^(Not now|ไม่ใช่ตอนนี้|ภายหลัง)$/i
  const SHARED = /Your post has been shared|Post shared|แชร์โพสต์ของคุณแล้ว|แชร์โพสต์แล้ว/i

  const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].filter(visible)

  function findCreate() {
    // The sidebar item is a link whose icon carries the label.
    const icon = [...document.querySelectorAll('svg[aria-label]')].find(svg => CREATE.test(svg.getAttribute('aria-label')))
    return icon?.closest('a, [role="button"], [role="link"]') || findButton(CREATE)
  }

  const fileInput = () => dialogs().map(d => d.querySelector('input[type="file"]')).find(Boolean)
    || document.querySelector('form input[type="file"][accept*="image"]')

  const captionBox = () => dialogs().map(d => d.querySelector('[contenteditable="true"][role="textbox"], div[contenteditable="true"]')).find(el => el && visible(el))

  async function dismissPopups() {
    for (let i = 0; i < 2; i++) {
      const button = findButton(NOT_NOW)
      if (!button) return
      button.click()
      await sleep(800)
    }
  }

  async function run(task) {
    const ui = taskBanner()
    try {
      if (!task.images.length) throw new Error('Instagram ต้องมีรูปอย่างน้อย 1 รูป')
      ui.say(`${task.propertyCode ? `${task.propertyCode} → ` : ''}เปิดหน้าสร้างโพส Instagram…`)
      await waitFor(() => findCreate() || /Log in|เข้าสู่ระบบ/i.test(document.body.innerText) && document.querySelector('input[name="password"]'), { timeout: 25000 })
      if (document.querySelector('input[name="password"]')) throw new Error('ยังไม่ได้ล็อกอิน Instagram ใน Chrome นี้')
      await dismissPopups()
      const create = findCreate()
      if (!create) throw new Error('ไม่พบปุ่ม "สร้าง" ของ Instagram')
      create.click()

      // Newer layouts open a small menu (Post / Live / AI) first.
      let input = await waitFor(fileInput, { timeout: 4000 })
      if (!input) {
        const postItem = await waitFor(() => {
          const icon = [...document.querySelectorAll('svg[aria-label]')].find(svg => POST_MENU.test(svg.getAttribute('aria-label')))
          return icon?.closest('a, [role="button"], [role="link"]') || findButton(POST_MENU)
        }, { timeout: 5000 })
        postItem?.click()
        input = await waitFor(fileInput, { timeout: 10000 })
      }
      if (!input) throw new Error('เปิดหน้าต่างสร้างโพสไม่สำเร็จ')

      ui.say(`แนบรูป ${task.images.length} รูป…`)
      setFiles(input, await toJpegFiles(task.images))

      // Crop, then filters: press "Next" until the caption box shows.
      for (let step = 0; step < 3 && !captionBox(); step++) {
        const next = await waitFor(() => dialogs().map(d => findButton(NEXT, d)).find(Boolean), { timeout: 20000 })
        if (!next) break
        await sleep(800)
        next.click()
        await sleep(1500)
      }
      const box = await waitFor(captionBox, { timeout: 15000 })
      if (!box) throw new Error('ไม่พบช่องเขียนคำบรรยาย (รูปอัปโหลดไม่สำเร็จ?)')

      ui.say('ใส่คำบรรยาย…')
      await insertText(box, task.text)
      const share = await waitFor(() => { const b = dialogs().map(d => findButton(SHARE, d)).find(Boolean); return isEnabled(b) ? b : null }, { timeout: 30000 })
      if (!share) throw new Error('ปุ่มแชร์ไม่พร้อม')

      if (task.mode === 'auto') {
        await sleep(1000 + Math.random() * 2000)
        ui.say('กดแชร์…')
        share.click()
        if (!(await waitFor(() => SHARED.test(document.body.innerText), { timeout: 120000, interval: 1000 }))) {
          throw new Error('กดแชร์แล้วไม่เห็นข้อความว่าแชร์สำเร็จ ตรวจในโปรไฟล์ Instagram อีกครั้ง')
        }
        report('posted')
        ui.say('โพสแล้ว แท็บนี้จะปิดเอง')
        return
      }

      report('waiting_user')
      ui.say('ตรวจรูปและคำบรรยาย แล้วกด "แชร์" เอง')
      ui.showDone(true)
      if (await waitFor(() => SHARED.test(document.body.innerText), { timeout: 30 * 60 * 1000, interval: 1000 })) {
        report('posted')
        ui.say('โพสแล้ว ปิดแท็บนี้ได้เลย')
        ui.showDone(false)
      }
    } catch (error) {
      report('failed', error.message)
      ui.say(`ไม่สำเร็จ: ${error.message}`)
    }
  }

  getTask().then(response => { if (response?.task) run(response.task) })
})()
