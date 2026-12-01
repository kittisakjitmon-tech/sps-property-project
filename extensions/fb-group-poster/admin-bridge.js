/* global chrome */
// Runs on the SPS admin site. Relays messages between the admin page (window.postMessage)
// and the extension's background worker. The page never talks to Facebook directly.
(() => {
  const PAGE = 'sps-admin'
  const EXT = 'sps-fb-extension'
  const ALLOWED = new Set(['ping', 'start', 'cancel', 'status', 'scanGroups', 'track'])
  const RELAY = new Set(['progress', 'scanResult', 'trackProgress', 'trackResult'])
  const version = chrome.runtime.getManifest().version

  const post = message => window.postMessage({ source: EXT, ...message }, location.origin)

  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin) return
    const data = event.data
    if (!data || data.source !== PAGE || !ALLOWED.has(data.type)) return
    if (data.type === 'ping') {
      post({ type: 'pong', replyTo: data.id, version })
      return
    }
    try {
      const response = await chrome.runtime.sendMessage({ type: `admin:${data.type}`, payload: data.payload })
      post({ type: 'reply', replyTo: data.id, ...response })
    } catch (error) {
      post({ type: 'reply', replyTo: data.id, ok: false, error: String(error?.message || error) })
    }
  })

  chrome.runtime.onMessage.addListener(message => {
    if (RELAY.has(message?.type)) post(message)
  })

  document.documentElement.dataset.spsFbExtension = version
  post({ type: 'hello', version })
})()
