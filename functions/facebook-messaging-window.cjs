const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000

function toMillisValue(value) {
  return value?.toMillis?.() ?? (Number(value) || 0)
}

function isMessagingWindowOpen(lastInboundAt, now = Date.now()) {
  const inbound = toMillisValue(lastInboundAt)
  return inbound > 0 && inbound <= now && now - inbound < MESSAGING_WINDOW_MS
}

module.exports = { isMessagingWindowOpen, toMillisValue }
