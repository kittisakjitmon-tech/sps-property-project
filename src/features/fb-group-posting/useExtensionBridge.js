import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

// Talks to the "SPS โพสกลุ่ม Facebook" Chrome extension through window.postMessage.
// The extension's admin-bridge.js relays to its background worker.
const PAGE = 'sps-admin'
const EXT = 'sps-fb-extension'
const REPLY_TIMEOUT_MS = 15000
// A reader run that sends nothing for this long is treated as stopped (e.g. Chrome restarted it).
const READER_SILENCE_MS = 3 * 60 * 1000

/**
 * onProgress(job): posting progress. onTrackResults(results): post status results to save
 * (also delivered on load for checks that ran while the page was closed).
 */
export function useExtensionBridge({ onProgress, onTrackResults } = {}) {
  const [version, setVersion] = useState(() => document.documentElement.dataset.spsFbExtension || '')
  const [checked, setChecked] = useState(false)
  const [job, setJob] = useState(null)
  const [scan, setScan] = useState({ running: false, groups: null, error: '' })
  const [tracking, setTracking] = useState({ running: false, done: 0, total: 0, error: '', daily: false })
  const pending = useRef(new Map())
  const silence = useRef(null)

  const receiveJob = useEffectEvent(nextJob => {
    setJob(nextJob)
    if (nextJob) onProgress?.(nextJob)
  })
  const receiveTrack = useEffectEvent(results => { if (results?.length) onTrackResults?.(results) })

  const send = useCallback((type, payload) => new Promise((resolve, reject) => {
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const timer = setTimeout(() => {
      pending.current.delete(id)
      reject(new Error('Extension ไม่ตอบกลับ ลองรีเฟรชหน้านี้'))
    }, REPLY_TIMEOUT_MS)
    pending.current.set(id, data => { clearTimeout(timer); resolve(data) })
    window.postMessage({ source: PAGE, id, type, payload }, window.location.origin)
  }), [])

  const watchSilence = useCallback(() => {
    clearTimeout(silence.current)
    silence.current = setTimeout(() => {
      setScan(s => (s.running ? { ...s, running: false, error: 'Extension หยุดตอบ ลองใหม่อีกครั้ง' } : s))
      setTracking(t => (t.running ? { ...t, running: false, error: 'Extension หยุดตอบ ลองใหม่อีกครั้ง' } : t))
    }, READER_SILENCE_MS)
  }, [])

  // Subscribe to the extension (an external system), then ask what it is doing now.
  useEffect(() => {
    function onMessage(event) {
      if (event.source !== window || event.origin !== window.location.origin) return
      const data = event.data
      if (!data || data.source !== EXT) return
      if (data.version) setVersion(data.version)
      if (data.type === 'progress') receiveJob(data.job)
      if (data.type === 'scanResult') {
        clearTimeout(silence.current)
        setScan({ running: false, groups: data.ok ? data.groups : null, error: data.ok ? '' : data.error })
      }
      if (data.type === 'trackProgress') {
        watchSilence()
        setTracking(t => ({ ...t, running: true, done: data.done, total: data.total }))
        receiveTrack([data.result])
      }
      if (data.type === 'trackResult') {
        clearTimeout(silence.current)
        setTracking(t => ({ ...t, running: false, error: data.ok ? '' : data.error }))
      }
      const resolve = data.replyTo && pending.current.get(data.replyTo)
      if (resolve) {
        pending.current.delete(data.replyTo)
        resolve(data)
      }
    }
    window.addEventListener('message', onMessage)
    send('ping')
      .then(() => send('status'))
      .then(reply => {
        if (!reply.ok) return
        receiveJob(reply.job)
        receiveTrack(reply.trackResults?.results)
        setTracking(t => ({ ...t, daily: Boolean(reply.trackDaily), running: reply.reader === 'track' }))
        setScan(s => ({ ...s, running: reply.reader === 'scan' }))
      })
      .catch(() => {})
      .finally(() => setChecked(true))
    return () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(silence.current)
    }
  }, [send, watchSilence])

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

  const scanGroups = useCallback(async () => {
    setScan({ running: true, groups: null, error: '' })
    const reply = await send('scanGroups').catch(error => ({ ok: false, error: error.message }))
    if (!reply.ok) setScan({ running: false, groups: null, error: reply.error })
    else watchSilence()
  }, [send, watchSilence])

  const clearScan = useCallback(() => setScan({ running: false, groups: null, error: '' }), [])

  /** posts: [{ key, groupUrl, code, postedAt }]. runNow checks now; daily keeps a daily check on. */
  const track = useCallback(async (posts, { runNow = true, daily = false } = {}) => {
    const reply = await send('track', { posts, runNow, daily }).catch(error => ({ ok: false, error: error.message }))
    if (!reply.ok) {
      setTracking(t => ({ ...t, running: false, error: reply.error }))
      return
    }
    setTracking(t => ({ ...t, daily, running: runNow || t.running, done: runNow ? 0 : t.done, total: runNow ? posts.length : t.total, error: '' }))
    if (runNow) watchSilence()
  }, [send, watchSilence])

  const active = job?.state === 'running' || job?.state === 'waiting'
  return { installed: Boolean(version), checked, version, job, active, start, cancel, scan, scanGroups, clearScan, tracking, track }
}
