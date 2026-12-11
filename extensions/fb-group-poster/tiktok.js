// Runs on tiktok.com (after common.js). Does nothing unless the background worker opened this tab
// for a posting job. On TikTok Studio's upload page it picks the photos (a photo post), writes
// the caption and posts (auto mode) or waits for the person to press "Post" (review mode).
(() => {
  if (window.__spsTtPoster) return
  window.__spsTtPoster = true

  const { sleep, visible, waitFor, findButton, isEnabled, insertText, toJpegFiles, setFiles, taskBanner, report, getTask } = globalThis.__sps

  const PHOTO_TAB = /^(Photos?|Images?|รูปภาพ|รูป)$/i
  const POST = /^(Post|โพสต์)$/i
  const POST_NOW = /^(Post now|โพสต์เลย|โพสต์ตอนนี้)$/i
  const POSTED = /Your (post|video) (has been|is being) (uploaded|posted)|uploaded successfully|โพสต์ของคุณ.*(อัปโหลด|เผยแพร่)|อัปโหลดสำเร็จ/i

  const imageInput = () => [...document.querySelectorAll('input[type="file"]')].find(input => /image|\.jpe?g|\.png/i.test(input.accept || ''))
  const anyInput = () => document.querySelector('input[type="file"]')
  const captionBox = () => [...document.querySelectorAll('.public-DraftEditor-content[contenteditable="true"], [contenteditable="true"]')].find(visible)
  const postButton = () => document.querySelector('button[data-e2e="post_video_button"]') || findButton(POST)
  const posted = () => POSTED.test(document.body.innerText) || /\/tiktokstudio\/content/.test(location.pathname)

  async function run(task) {
    const ui = taskBanner()
    try {
      if (!task.images.length) throw new Error('TikTok ต้องมีรูปอย่างน้อย 1 รูป')
      ui.say(`${task.propertyCode ? `${task.propertyCode} → ` : ''}เปิดหน้าอัปโหลด TikTok…`)
      if (!(await waitFor(anyInput, { timeout: 30000 }))) {
        throw new Error(/login/.test(location.pathname) ? 'ยังไม่ได้ล็อกอิน TikTok ใน Chrome นี้' : 'ไม่พบช่องอัปโหลดของ TikTok Studio')
      }
      // Some layouts keep photos behind their own tab.
      let input = imageInput()
      if (!input) {
        findButton(PHOTO_TAB)?.click()
        input = await waitFor(imageInput, { timeout: 5000 })
      }
      if (!input) throw new Error('TikTok บนเว็บของบัญชีนี้ยังไม่รับโพสแบบรูปภาพ')

      ui.say(`แนบรูป ${task.images.length} รูป…`)
      setFiles(input, await toJpegFiles(task.images))

      const box = await waitFor(captionBox, { timeout: 60000 })
      if (!box) throw new Error('ไม่พบช่องเขียนคำบรรยาย (รูปอัปโหลดไม่สำเร็จ?)')
      await sleep(1500)
      ui.say('ใส่คำบรรยาย…')
      // TikTok fills in the file name: clear it first.
      box.focus()
      document.execCommand('selectAll', false)
      document.execCommand('delete', false)
      await insertText(box, task.text)

      const button = await waitFor(() => { const b = postButton(); return isEnabled(b) && b.getAttribute('data-disabled') !== 'true' ? b : null }, { timeout: 120000, interval: 1000 })
      if (!button) throw new Error('ปุ่มโพสต์ไม่พร้อม (รูปอัปโหลดไม่เสร็จ?)')

      if (task.mode === 'auto') {
        await sleep(1000 + Math.random() * 2000)
        ui.say('กดโพสต์…')
        button.click()
        // A "post now?" confirmation can appear (e.g. while a content check is still running).
        const confirm = await waitFor(() => findButton(POST_NOW) || (posted() && 'done'), { timeout: 8000 })
        if (confirm && confirm !== 'done') confirm.click()
        if (!(await waitFor(posted, { timeout: 120000, interval: 1000 }))) {
          throw new Error('กดโพสต์แล้วไม่เห็นข้อความว่าโพสสำเร็จ ตรวจใน TikTok Studio อีกครั้ง')
        }
        report('posted')
        ui.say('โพสแล้ว แท็บนี้จะปิดเอง')
        return
      }

      report('waiting_user')
      ui.say('ตรวจรูปและคำบรรยาย แล้วกด "โพสต์" เอง')
      ui.showDone(true)
      if (await waitFor(posted, { timeout: 30 * 60 * 1000, interval: 1000 })) {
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
