import { useState } from 'react'

const PAGE_KEY = 'sps-post-fb-page'

function readPage() {
  try {
    const saved = JSON.parse(localStorage.getItem(PAGE_KEY) || '{}')
    return { name: String(saved.name || ''), url: String(saved.url || '') }
  } catch {
    return { name: '', url: '' }
  }
}

/** The Facebook Page this Chrome posts to, remembered in this browser (the extension is per-Chrome too). */
export function useSavedPage() {
  const [page, setPage] = useState(readPage)
  const save = next => {
    setPage(next)
    localStorage.setItem(PAGE_KEY, JSON.stringify(next))
  }
  return [page, save]
}
