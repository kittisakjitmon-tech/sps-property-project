import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

// Talks to the "SPS โพสกลุ่ม Facebook" Chrome extension through window.postMessage.
// The extension's admin-bridge.js relays to its background worker.
const PAGE = 'sps-admin'
const EXT = 'sps-fb-extension'
const REPLY_TIMEOUT_MS = 15000

export function useExtensionBridge({ onProgress } = {}) {
  const [version, setVersion] = useState(() => document.documentElement.dataset.spsFbExtension || '')
  const [checked, setChecked] = useState(false)
  const [job, setJob] = useState(null)
  const pending = useRef(new Map())

  const receiveJob = useEffectEvent(nextJob => {
    setJob(nextJob)
    if (nextJob) onProgress?.(nextJob)
  })

  const send = useCallback((type, payload) => new Promise((resolve, reject) => {
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const timer = setTimeout(() => {
      pending.current.delete(id)
      reject(new Error('Extension ไม่ตอบกลับ ลองรีเฟรชหน้านี้'))
    }, REPLY_TIMEOUT_MS)
    pending.current.set(id, data => { clearTimeout(timer); resolve(data) })
    window.postMessage({ source: PAGE, id, type, payload }, window.location.origin)
  }), [])

  // Subscribe to the extension (an external system), then ask what it is doing now.
  useEffect(() => {
    function onMessage(event) {
      if (event.source !== window || event.origin !== window.location.origin) return
      const data = event.data
      if (!data || data.source !== EXT) return
      if (data.version) setVersion(data.version)
      if (data.type === 'progress') receiveJob(data.job)
      const resolve = data.replyTo && pending.current.get(data.replyTo)
      if (resolve) {
        pending.current.delete(data.replyTo)
        resolve(data)
      }
    }
    window.addEventListener('message', onMessage)
    send('ping')
      .then(() => send('status'))
      .then(reply => { if (reply.ok) receiveJob(reply.job) })
      .catch(() => {})
      .finally(() => setChecked(true))
    return () => window.removeEventListener('message', onMessage)
  }, [send])

  const start = useCallback(async payload => {
    const reply = await send('start', payload)
    if (!reply.ok) throw new Error(reply.error || 'เริ่มงานโพสไม่สำเร็จ')
    setJob(reply.job)
    return reply.job
  }, [send])

  const cancel = useCallback(async () => {
    const reply = await send('cancel')
    if (!reply.ok) throw new Error(reply.error || 'หยุดงานไม่สำเร็จ')
    setJob(reply.job)
  }, [send])

  const active = job?.state === 'running' || job?.state === 'waiting'
  return { installed: Boolean(version), checked, version, job, active, start, cancel }
}
