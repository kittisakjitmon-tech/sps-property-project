import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { adminDb } from '../../lib/firebase'
import { useAdminAuth } from '../../context/AdminAuthContext'
import { normalizeGroupUrl } from './groupPostText'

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

  const addGroup = useCallback(async ({ name, url }) => {
    const cleanUrl = normalizeGroupUrl(url)
    if (!cleanUrl) throw new Error('ลิงก์ต้องเป็นลิงก์กลุ่ม เช่น https://www.facebook.com/groups/123456')
    if (items.some(group => group.url === cleanUrl)) throw new Error('มีกลุ่มนี้อยู่แล้ว')
    await addDoc(collection(adminDb, 'fb_groups'), {
      name: String(name || '').trim() || cleanUrl.split('/').pop(),
      url: cleanUrl,
      createdAt: serverTimestamp(),
      createdBy: user?.uid || '',
      lastPostedAt: null,
      lastPropertyCode: '',
    })
  }, [items, user])

  const removeGroup = useCallback(id => deleteDoc(doc(adminDb, 'fb_groups', id)), [])

  // Saves each finished group of a job once: a log row, and "last posted" on the group.
  const saved = useRef(new Set())
  const recordJob = useCallback(async job => {
    const writes = []
    job.items.forEach((item, index) => {
      if (!['posted', 'failed', 'skipped'].includes(item.status)) return
      const key = `${job.id}_${index}`
      if (saved.current.has(key)) return
      saved.current.add(key)
      const finishedAt = item.finishedAt ? Timestamp.fromMillis(item.finishedAt) : serverTimestamp()
      writes.push(setDoc(doc(adminDb, 'fb_group_posts', key), {
        jobId: job.id,
        groupId: item.groupId,
        groupName: item.groupName,
        groupUrl: item.groupUrl,
        propertyId: job.meta?.propertyId || '',
        propertyCode: job.meta?.propertyCode || '',
        status: item.status,
        error: item.error || '',
        mode: job.mode,
        finishedAt,
        createdBy: user?.uid || '',
      }, { merge: true }))
      if (item.status === 'posted' && item.groupId) {
        writes.push(updateDoc(doc(adminDb, 'fb_groups', item.groupId), {
          lastPostedAt: finishedAt,
          lastPropertyCode: job.meta?.propertyCode || '',
        }))
      }
    })
    const results = await Promise.allSettled(writes)
    results.filter(r => r.status === 'rejected').forEach(r => console.error('บันทึกผลโพสกลุ่มไม่สำเร็จ', r.reason))
  }, [user])

  return { groups: items, loading, error, addGroup, removeGroup, recordJob }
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
