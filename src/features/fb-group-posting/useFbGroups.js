import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { adminDb } from '../../lib/firebase'
import { useAdminAuth } from '../../context/AdminAuthContext'
import { normalizeGroupUrl, postKey } from './groupPostText'

const HISTORY_LIMIT = 500

function useSnapshot(buildQuery, errorMessage) {
  const [state, setState] = useState({ items: [], loading: true, error: '' })
  useEffect(() => onSnapshot(buildQuery(), snapshot => {
    setState({ items: snapshot.docs.map(d => ({ id: d.id, ...d.data() })), loading: false, error: '' })
  }, failure => {
    console.error(errorMessage, failure)
    setState(prev => ({ ...prev, loading: false, error: errorMessage }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [])
  return state
}

/** Facebook groups the team posts to (fb_groups: { name, url, lastPostedAt, lastPropertyCode }). */
export function useFbGroups() {
  const { user } = useAdminAuth()
  const { items, loading, error } = useSnapshot(
    () => query(collection(adminDb, 'fb_groups'), orderBy('name')),
    'โหลดรายชื่อกลุ่มไม่สำเร็จ กรุณาตรวจสอบสิทธิ์และ Firestore Rules',
  )

  const newGroup = useCallback((name, url) => ({
    name: String(name || '').trim() || url.split('/').pop(),
    url,
    createdAt: serverTimestamp(),
    createdBy: user?.uid || '',
    lastPostedAt: null,
    lastPropertyCode: '',
  }), [user])

  const addGroup = useCallback(async ({ name, url }) => {
    const cleanUrl = normalizeGroupUrl(url)
    if (!cleanUrl) throw new Error('ลิงก์ต้องเป็นลิงก์กลุ่ม เช่น https://www.facebook.com/groups/123456')
    if (items.some(group => group.url === cleanUrl)) throw new Error('มีกลุ่มนี้อยู่แล้ว')
    await setDoc(doc(collection(adminDb, 'fb_groups')), newGroup(name, cleanUrl))
  }, [items, newGroup])

  /** Adds many groups at once (from the joined-groups scan); skips ones already saved. Returns the count added. */
  const addGroups = useCallback(async list => {
    const known = new Set(items.map(group => group.url))
    const fresh = []
    for (const { name, url } of list) {
      const cleanUrl = normalizeGroupUrl(url)
      if (!cleanUrl || known.has(cleanUrl)) continue
      known.add(cleanUrl)
      fresh.push(newGroup(name, cleanUrl))
    }
    for (let i = 0; i < fresh.length; i += 400) {
      const batch = writeBatch(adminDb)
      fresh.slice(i, i + 400).forEach(data => batch.set(doc(collection(adminDb, 'fb_groups')), data))
      await batch.commit()
    }
    return fresh.length
  }, [items, newGroup])

  const removeGroup = useCallback(id => deleteDoc(doc(adminDb, 'fb_groups', id)), [])

  // Saves each finished post of a job once: a history row, and "last posted" on the group.
  const saved = useRef(new Set())
  const recordJob = useCallback(async job => {
    const writes = []
    job.items.forEach((item, index) => {
      if (!['posted', 'failed', 'skipped'].includes(item.status)) return
      const key = postKey(job.id, index)
      if (saved.current.has(key)) return
      saved.current.add(key)
      const finishedAt = item.finishedAt ? Timestamp.fromMillis(item.finishedAt) : serverTimestamp()
      const propertyCode = item.propertyCode || job.meta?.propertyCode || ''
      const channel = item.channel || 'fb_group'
      writes.push(setDoc(doc(adminDb, 'fb_group_posts', key), {
        jobId: String(job.id),
        groupId: String(item.groupId || ''),
        groupName: String(item.groupName || ''),
        groupUrl: String(item.groupUrl || ''),
        channel,
        url: String(item.url || item.groupUrl || ''),
        propertyId: String(item.propertyId || job.meta?.propertyId || ''),
        propertyCode,
        status: item.status,
        error: item.error || '',
        mode: job.mode === 'auto' ? 'auto' : 'review',
        finishedAt,
        createdBy: user?.uid || '',
      }, { merge: true }))
      if (item.status === 'posted' && channel === 'fb_group' && item.groupId) {
        writes.push(updateDoc(doc(adminDb, 'fb_groups', item.groupId), { lastPostedAt: finishedAt, lastPropertyCode: propertyCode }))
      }
    })
    const results = await Promise.allSettled(writes)
    results.filter(r => r.status === 'rejected').forEach(r => console.error('บันทึกผลโพสกลุ่มไม่สำเร็จ', r.reason))
  }, [user])

  return { groups: items, loading, error, addGroup, addGroups, removeGroup, recordJob }
}

/** Recent posting results (groups, Page, Instagram, TikTok), newest first (fb_group_posts). */
export function usePostHistory() {
  const { items, loading, error } = useSnapshot(
    () => query(collection(adminDb, 'fb_group_posts'), orderBy('finishedAt', 'desc'), limit(HISTORY_LIMIT)),
    'โหลดประวัติการโพสไม่สำเร็จ',
  )

  // Status checks from the extension: [{ key, status, postUrl, reactions, comments, shares, recentComments, checkedAt }].
  const saveTrackResults = useCallback(async results => {
    const writes = results.filter(r => r?.key).map(({ key, checkedAt, ...track }) => setDoc(doc(adminDb, 'fb_group_posts', key), {
      track: { ...track, checkedAt: Timestamp.fromMillis(checkedAt || Date.now()) },
    }, { merge: true }))
    const outcome = await Promise.allSettled(writes)
    outcome.filter(r => r.status === 'rejected').forEach(r => console.error('บันทึกสถานะโพสไม่สำเร็จ', r.reason))
  }, [])

  const markCommentsSeen = useCallback(row => updateDoc(doc(adminDb, 'fb_group_posts', row.id), {
    commentsSeen: Number(row.track?.comments) || 0,
  }), [])

  return { history: items, loading, error, saveTrackResults, markCommentsSeen }
}

/** Live listings with everything needed to write a post (images, description, price). */
export function useAvailableProperties() {
  const { items, loading, error } = useSnapshot(
    () => query(collection(adminDb, 'properties'), where('status', '==', 'available')),
    'โหลดรายการทรัพย์ไม่สำเร็จ',
  )
  const properties = useMemo(() => items.filter(item => item.displayId), [items])
  return { properties, loading, error }
}
