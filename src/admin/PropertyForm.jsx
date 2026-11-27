import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAdminAuth } from '../context/AdminAuthContext'
import LocationAutocomplete from '../components/LocationAutocomplete'
import MapPicker from '../components/MapPicker'
import ModernProgressLoader from '../components/ModernProgressLoader'
import { useProgressLoader } from '../hooks/useProgressLoader'
import {
  getPropertyByIdOnce,
  getPropertiesOnce,
  createProperty,
  updatePropertyById,
  deletePropertyById,
  uploadPropertyImageWithProgress,
} from '../lib/firestore'
import { adminDb } from '../lib/firebase'
import { propertyStatus } from '../lib/propertyManagement'
import MoneyInput from '../components/ui/MoneyInput'
import { formatPropertyPrice } from '../lib/priceFormat'
import { normalizeListingTitle, listingContentIssues } from '../lib/propertyContentRules'
import './property-form.css'
import { readDraft } from '../features/ai-property/draftStore'
import { renderCoverImage } from '../features/ai-property/coverImage'
import { fileToDataUrl, attachmentToFile, draftToForm, validateDraft } from '../features/ai-property/propertyDraft'
import { generatePropertyID, checkPropertyIdDuplicate } from '../lib/propertyId'
import { logActivity } from '../services/activityLogger'
import { fetchAndCacheNearbyPlaces } from '../services/nearbyPlacesService'
import { compressUploadFiles } from '../features/ai-property/photoUpload'
import { generateAutoTags, mergeTags } from '../lib/autoTags'
import { ImagePlus, X, ArrowLeft, RefreshCw, Plus, Star, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import GoogleMapsInputWithPreview from '../components/GoogleMapsInputWithPreview'
import PropertyExporter from './components/PropertyExporter'
import PropertyQuotation from '../features/quotation/PropertyQuotation'
import { PROPERTY_TYPES, getPropertyLabel } from '../constants/propertyTypes'
import PropertyCompletionLink from '../features/property-completion/PropertyCompletionLink'
import { createCompletionLink } from '../features/property-completion/completionApi'
import PropertyGroupsEditor from '../features/property-groups/PropertyGroupsEditor'
import { buildGroups, splitGroups, groupIssues } from '../lib/propertyGroups'

// CATEGORIES removed, using PROPERTY_TYPES from constants

// ประกาศที่ขึ้นแสดงบนเว็บ (ตรงกับ Firestore Rules: ไม่มีสถานะถือว่าว่าง)
const isLiveListing = (data) => ['available', 'ว่าง', ''].includes(data?.status ?? '') || data?.availability === 'available'

const STATUS_OPTIONS = [
  { value: 'available', label: 'ว่าง', color: 'bg-green-100 text-green-900' },
  { value: 'reserved', label: 'ติดจอง', color: 'bg-yellow-100 text-yellow-900' },
  { value: 'sold', label: 'ขายแล้ว', color: 'bg-blue-100 text-blue-900' },
  { value: 'pending', label: 'รออนุมัติ', color: 'bg-orange-100 text-orange-900' },
]

const BUY_SUB_STATUS_OPTIONS = [
  { value: 'มือ 1', label: 'มือ 1', color: 'bg-blue-100 text-blue-900' },
  { value: 'มือ 2', label: 'มือ 2', color: 'bg-slate-100 text-slate-900' },
]

const RENT_AVAILABILITY_OPTIONS = [
  { value: 'available', label: 'ว่าง', color: 'bg-green-100 text-green-800' },
  { value: 'reserved', label: 'ติดจอง', color: 'bg-red-100 text-red-800' },
]

// Listing Type Options (ประเภทการดีล)
const LISTING_TYPE_OPTIONS = [
  { value: 'sale', label: 'ซื้อ' },
  { value: 'rent', label: 'เช่า/ผ่อนตรง' },
]

// Sub Listing Type Options (ตัวเลือกย่อยสำหรับเช่า/ผ่อนตรง)
const SUB_LISTING_TYPE_OPTIONS = [
  { value: 'rent_only', label: 'เช่า' },
  { value: 'installment_only', label: 'ผ่อนตรง' },
]

// Property Condition Options (สภาพบ้าน - สำหรับซื้อเท่านั้น)
const PROPERTY_CONDITION_OPTIONS = [
  { value: 'มือ 1', label: 'มือ 1', color: 'bg-blue-100 text-blue-800' },
  { value: 'มือ 2', label: 'มือ 2', color: 'bg-slate-100 text-slate-800' },
]

// Sale Availability Options (สถานะการขาย - สำหรับซื้อเท่านั้น)
const SALE_AVAILABILITY_OPTIONS = [
  { value: 'available', label: 'ว่าง', color: 'bg-green-100 text-green-800' },
  { value: 'reserved', label: 'ติดจอง', color: 'bg-yellow-100 text-yellow-900' },
  { value: 'sold', label: 'ขายแล้ว', color: 'bg-red-100 text-red-800' },
]

const defaultForm = {
  title: '',
  price: '',
  priceMax: '',
  propertyId: '',
  displayId: '',
  type: 'SPS-CD-ID',
  locationDisplay: '',
  location: { province: '', district: '', subDistrict: '' },
  bedrooms: 2,
  bathrooms: 1,
  area: '',
  usableAreaSqm: '',
  description: '',
  images: [],
  coverImageUrl: '', // URL ของภาพหน้าปก
  agentContact: { name: '', lineId: '', phone: '' },
  featured: false,
  isRental: false,
  directInstallment: false,
  hotDeal: false,
  listingType: 'sale', // ประเภทการดีล: 'sale' หรือ 'rent'
  subListingType: '', // ตัวเลือกย่อยสำหรับเช่า/ผ่อนตรง: 'rent_only' หรือ 'installment_only'
  propertyCondition: '', // สภาพบ้าน: 'มือ 1' หรือ 'มือ 2' (สำหรับซื้อเท่านั้น)
  availability: 'available', // สถานะ: 'available', 'sold' (ซื้อ) หรือ 'available', 'reserved' (เช่า)
  status: 'available', // เก็บไว้เพื่อ backward compatibility
  propertySubStatus: '', // เก็บไว้เพื่อ backward compatibility
  showPrice: true,
  commissionRate: 3, // ค่าคอมมิชชั่น (%)
  bankPrice: '', // ราคาหน้าสัญญา / ราคาประเมิน
  customTags: [],
  project: '', // ระบบโครงการ (ชื่อโครงการที่บ้านหลังนี้อยู่)
  mapUrl: '',
  lat: null,
  lng: null,
  nearbyPlace: [],
  locationLabel: '', // ชื่อเรียกทำเลที่ 1 เมื่อทรัพย์มีหลายทำเล
  variantLabel: '', // ชื่อแบบบ้านที่ 1 เมื่อทรัพย์มีหลายแบบ
  extraLocations: [],
  extraVariants: [],
}

export default function PropertyForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const aiDraftId = searchParams.get('aiDraft')
  const [aiReview, setAiReview] = useState(null)
  const [aiImportError, setAiImportError] = useState('')
  const [aiReviewed, setAiReviewed] = useState(false)
  const { user, userRole } = useAdminAuth()
  const isEdit = Boolean(id)
  const [form, setForm] = useState(defaultForm)
  const originalPrice = useRef(null)
  // ประกาศนี้ขึ้นเว็บอยู่แล้วหรือยัง (member แก้ประกาศที่อนุมัติแล้วได้โดยไม่ต้องอนุมัติใหม่)
  const [originalLive, setOriginalLive] = useState(false)
  const originalVersion = useRef(null)
  const uploadedCompletionPhotos = useRef(new WeakMap())
  const [sharing, setSharing] = useState(false)
  const [completionLink, setCompletionLink] = useState(null)
  const [loading, setLoading] = useState(isEdit || Boolean(aiDraftId))
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [refreshingNearby, setRefreshingNearby] = useState(false)
  const [nearbyStatusMessage, setNearbyStatusMessage] = useState('')
  const [, setUploadingFiles] = useState([])
  const [newFiles, setNewFiles] = useState([])
  const [manualCoverSource, setManualCoverSource] = useState(null)
  const [manualCoverReady, setManualCoverReady] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [allProperties, setAllProperties] = useState([])
  const [displayIdManuallyEdited, setDisplayIdManuallyEdited] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [committedLocationDisplay, setCommittedLocationDisplay] = useState('')
  const [isCustomProject, setIsCustomProject] = useState(false)
  const progressLoader = useProgressLoader()

  useEffect(() => {
    getPropertiesOnce().then(setAllProperties)
  }, [])

  // Only explicit AI draft links can populate a NEW form. Never overwrite an edit.
  useEffect(() => {
    if (isEdit || !aiDraftId || !user?.uid) return
    let cancelled = false
    readDraft(`transfer:${user.uid}:${aiDraftId}`).then(draft => {
      if (cancelled) return
      if (!draft || Date.now() - draft.createdAt > 7 * 86400000) throw new Error('ไม่พบร่าง AI หรือร่างหมดอายุ กรุณากลับไปเปิดจากหน้าผู้ช่วยอีกครั้ง')
      const files = draft.files.map(attachmentToFile)
      setForm({ ...defaultForm, ...draft.form })
      setNewFiles(files)
      setCommittedLocationDisplay(draft.form.locationDisplay || '')
      setAiReview(draft)
    }).catch(err => { if (!cancelled) setAiImportError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [aiDraftId, isEdit, user?.uid])

  // ดึงรายชื่อโครงการที่ unique จากทรัพย์ทั้งหมด
  const existingProjects = useMemo(() => {
    const projects = allProperties
      .map((p) => p.project)
      .filter((p) => p && p.trim())
      .map((p) => p.trim())
    // Remove duplicates และ sort alphabetically
    return [...new Set(projects)].sort((a, b) => a.localeCompare(b, 'th'))
  }, [allProperties])

  // ตรวจสอบว่าโครงการปัจจุบันเป็น custom หรือไม่
  useEffect(() => {
    if (form.project && form.project.trim()) {
      const isExisting = existingProjects.includes(form.project.trim())
      setIsCustomProject(!isExisting)
    } else {
      setIsCustomProject(false)
    }
  }, [form.project, existingProjects])

  useEffect(() => {
    if (!isEdit && form.type && !displayIdManuallyEdited) {
      const nextId = generatePropertyID(form.type, allProperties)
      setForm((prev) => prev.displayId !== nextId ? { ...prev, displayId: nextId } : prev)
    }
  }, [isEdit, form.type, displayIdManuallyEdited, allProperties])

  useEffect(() => {
    if (!isEdit) return
    let cancelled = false
    getPropertyByIdOnce(id).then((p) => {
      if (cancelled || !p) return

      // Anyone can edit/view properties ( Admins see all, Agents see only their own in list)
      // No permission check needed here anymore

      originalPrice.current = Number(p.price) || 0
      setOriginalLive(isLiveListing(p))
      originalVersion.current = p.updatedAt?.toMillis?.() ?? null
      const loc = p.location || {}

      // Determine listingType from existing data
      let listingType = 'sale'
      if (p.listingType) {
        listingType = p.listingType
      } else if (p.isRental) {
        listingType = 'rent'
      }

      // Determine subListingType from existing data
      let subListingType = ''
      if (p.subListingType) {
        subListingType = p.subListingType
      } else if (p.directInstallment && listingType === 'rent') {
        // ถ้ามี directInstallment และเป็น rent ให้ตั้งเป็น 'installment_only'
        subListingType = 'installment_only'
      } else if (listingType === 'rent') {
        // ถ้าเป็น rent แต่ไม่มี directInstallment ให้ตั้งเป็น 'rent_only'
        subListingType = 'rent_only'
      }

      // Determine propertyCondition from existing data
      let propertyCondition = ''
      if (p.propertyCondition) {
        propertyCondition = p.propertyCondition
      } else if (p.propertySubStatus) {
        propertyCondition = p.propertySubStatus
      }

      const availability = propertyStatus(p)

      const initialLocationDisplay = p.locationDisplay ?? `${loc.district || ''} ${loc.province || ''}`.trim()
      const groups = splitGroups(p)
      const mv = groups.mainVariant
      setForm({
        title: p.title ?? '',
        price: mv ? (mv.price ?? '') : (p.price ?? ''),
        priceMax: mv ? (mv.priceMax ?? '') : (p.priceMax ?? ''),
        propertyId: p.propertyId ?? '',
        displayId: p.displayId ?? p.propertyId ?? '',
        type: p.type ?? 'SPS-CD-ID',
        locationDisplay: initialLocationDisplay,
        location: {
          province: loc.province ?? '',
          district: loc.district ?? '',
          subDistrict: loc.subDistrict ?? '',
        },
        bedrooms: (mv ? mv.bedrooms : p.bedrooms) ?? 2,
        bathrooms: (mv ? mv.bathrooms : p.bathrooms) ?? 1,
        area: mv && mv.landAreaSqw != null ? Number((mv.landAreaSqw * 4).toFixed(4)) : (p.area ?? ''),
        usableAreaSqm: (mv ? mv.usableAreaSqm : p.usableAreaSqm) ?? '',
        description: p.description ?? '',
        images: Array.isArray(p.images) ? p.images : [],
        coverImageUrl: p.coverImageUrl || '',
        agentContact: {
          name: p.agentContact?.name ?? '',
          lineId: p.agentContact?.lineId ?? '',
          phone: p.agentContact?.phone ?? '',
        },
        featured: Boolean(p.featured),
        isRental: Boolean(p.isRental),
        directInstallment: Boolean(p.directInstallment),
        hotDeal: Boolean(p.hotDeal),
        listingType,
        subListingType,
        propertyCondition,
        availability,
        status: p.status ?? 'available', // Keep for backward compatibility
        propertySubStatus: p.propertySubStatus ?? '', // Keep for backward compatibility
        showPrice: p.showPrice !== false,
        commissionRate: p.commissionRate ?? 3,
        bankPrice: (mv ? mv.bankPrice : p.bankPrice) ?? '',
        customTags: Array.isArray(p.customTags) ? p.customTags : [],
        project: p.project ?? '',
        mapUrl: p.mapUrl ?? '',
        lat: p.lat ?? null,
        lng: p.lng ?? null,
        nearbyPlace: Array.isArray(p.nearbyPlace) ? p.nearbyPlace : [],
        locationLabel: groups.mainLocationLabel,
        variantLabel: groups.mainVariantLabel,
        extraLocations: groups.extraLocations,
        extraVariants: groups.extraVariants,
      })
      setCommittedLocationDisplay(initialLocationDisplay)
    }).finally(() => setLoading(false))
    return () => { cancelled = true }
  }, [id, isEdit])

  const update = (partial) => setForm((prev) => ({ ...prev, ...partial }))

  // Auto-update tags when key fields change
  useEffect(() => {
    // Skip auto-update during initial load or if form is not ready
    if (loading || !form.title) return

    // ใช้ค่าพื้นที่ที่ยืนยันแล้วเท่านั้น (เลือกจากรายการ/กด Enter) ไม่ใช้ค่าที่กำลังพิมพ์
    const locationDisplayForTags = committedLocationDisplay || ''

    // Prepare property data for auto-tag generation
    const propertyDataForTags = {
      displayId: form.displayId || '',
      type: form.type,
      locationDisplay: locationDisplayForTags,
      nearbyPlace: form.nearbyPlace || [],
      listingType: form.listingType || (form.isRental ? 'rent' : 'sale'),
      subListingType: form.subListingType || null,
      directInstallment: form.directInstallment || form.subListingType === 'installment_only',
      availability: form.availability || 'available',
      status: form.status || form.availability || 'available',
      propertyCondition: form.propertyCondition || null,
      propertySubStatus: form.propertySubStatus || form.propertyCondition || null,
      price: Number(form.price) || 0,
    }

    // Generate auto tags
    const autoTags = generateAutoTags(propertyDataForTags)

    // Get current custom tags (exclude auto-generated ones)
    const currentCustomTags = Array.isArray(form.customTags) ? form.customTags.filter((tag) => tag && tag.trim()) : []

    // Merge custom tags with auto-generated tags
    const mergedTags = mergeTags(currentCustomTags, autoTags)

    // Only update if tags have changed (to avoid infinite loops)
    const currentTagsStr = JSON.stringify((form.customTags || []).sort())
    const mergedTagsStr = JSON.stringify(mergedTags.sort())

    if (currentTagsStr !== mergedTagsStr) {
      update({ customTags: mergedTags })
    }
  }, [
    form.price,
    form.availability,
    form.listingType,
    form.subListingType,
    form.propertyCondition,
    committedLocationDisplay,
    form.nearbyPlace,
    form.type,
    form.propertyId,
    // Don't include form.customTags to avoid infinite loop
    // Don't include form.locationDisplay so typing does not trigger tag update
    // Don't include loading to avoid updating during initial load
  ])

  const handleTypeChange = (newType) => {
    const isRental = newType === 'SPS-RP-ID' || newType === 'บ้านเช่า'
    const next = { type: newType, isRental }
    if (!isEdit && !displayIdManuallyEdited) {
      const nextId = generatePropertyID(newType, allProperties)
      next.displayId = nextId
    }
    if (isRental) {
      next.propertySubStatus = ''
      next.availability = 'available'
      next.listingType = 'rent'
      next.propertyCondition = ''
    } else {
      next.availability = 'available'
      next.propertySubStatus = ''
      next.listingType = 'sale'
      next.propertyCondition = ''
    }
    update(next)
  }

  const handleListingTypeChange = (newListingType) => {
    const next = { listingType: newListingType }

    if (newListingType === 'sale') {
      // ถ้าเปลี่ยนเป็น 'ซื้อ': reset availability, propertyCondition และ subListingType
      next.availability = 'available'
      next.propertyCondition = ''
      next.subListingType = ''
      next.isRental = false
      next.directInstallment = false
    } else if (newListingType === 'rent') {
      // ถ้าเปลี่ยนเป็น 'เช่า/ผ่อนตรง': reset propertyCondition และตั้งค่า subListingType default
      next.availability = 'available'
      next.propertyCondition = ''
      next.subListingType = form.subListingType || 'rent_only' // ถ้ายังไม่มีให้ default เป็น 'rent_only'
      next.isRental = true
    }

    update(next)
  }

  const handleSubListingTypeChange = (newSubListingType) => {
    const next = { subListingType: newSubListingType }

    // Sync directInstallment กับ subListingType
    if (newSubListingType === 'installment_only') {
      next.directInstallment = true
    } else if (newSubListingType === 'rent_only') {
      next.directInstallment = false
    }

    update(next)
  }

  const handleLocationSelect = (loc) => {
    if (!loc) return
    const displayName = loc.displayName || ''
    update({
      locationDisplay: displayName,
      location: {
        province: loc.province ?? '',
        district: loc.district ?? '',
        subDistrict: loc.subDistrict ?? '',
      },
    })
    // อัปเดต committedLocationDisplay เพื่อให้ tags ถูกต้อง
    setCommittedLocationDisplay(displayName)
  }

  const handleFileSelect = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    setCompressing(true)
    try {
      // Compress images before adding to state
      const compressedFiles = await compressUploadFiles(files, form.images.length + newFiles.length)
      setNewFiles((prev) => [...prev, ...compressedFiles])
      // ถ้ายังไม่มี coverImageUrl และยังไม่มีรูปภาพ ให้ตั้งรูปแรกเป็น coverImageUrl โดยอัตโนมัติ
      if (!form.coverImageUrl && form.images.length === 0) {
        const firstFileUrl = URL.createObjectURL(compressedFiles[0])
        setForm((prev) => ({ ...prev, coverImageUrl: firstFileUrl }))
      }
    } catch (err) {
      console.error('Error compressing images:', err)
      alert('เกิดข้อผิดพลาดในการบีบอัดรูปภาพ: ' + err.message)
      // Keep the current gallery unchanged when compression fails.
    } finally {
      setCompressing(false)
    }

    // Reset input to allow selecting same file again
    e.target.value = ''
  }

  const importPreparedDraft = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setCompressing(true)
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error('ไฟล์ร่างต้องไม่เกิน 30 MB')
      const data = JSON.parse(await file.text())
      if (data.schema !== 'sps-property-intake-v1' || !data.property || !Array.isArray(data.photos)) throw new Error('ไฟล์ร่างไม่ตรงรูปแบบที่รองรับ')
      validateDraft(data.property, { allowMissingLocation: true })
      if (data.photos.length > 15) throw new Error('นำเข้ารูปได้สูงสุด 15 รูป')
      const fields = draftToForm(data.property)
      let files = data.photos.map(attachmentToFile)
      const generateCover = Boolean(data.makeCover && files.length && fields.title && fields.locationDisplay)
      if (generateCover) {
        const cover = await renderCoverImage({ ...data.property, ...fields, landAreaSqw: data.property.landAreaSqw }, data.photos[0])
        files[0] = attachmentToFile(cover)
      }
      files = await compressUploadFiles(files)
      const groups = splitGroups(data.property)
      setForm({ ...defaultForm, ...fields, locationLabel: groups.mainLocationLabel, variantLabel: groups.mainVariantLabel, extraLocations: groups.extraLocations, extraVariants: groups.extraVariants })
      setNewFiles(files)
      setCommittedLocationDisplay(fields.locationDisplay)
      setAiReview({ questions: data.questions || [], coverGenerated: generateCover, originalPhotoCount: files.length - (generateCover ? 1 : 0) })
      setAiReviewed(false)
      setAiImportError('')
    } catch (err) { alert('นำเข้าร่างไม่สำเร็จ: ' + err.message) }
    finally { setCompressing(false) }
  }

  const prepareCompletionLink = async () => {
    if (saving || compressing || deleting || sharing) throw new Error('กรุณารอให้การทำงานปัจจุบันเสร็จก่อน')
    const title = normalizeListingTitle(form.title, form.project, form.locationDisplay, form.location)
    const contentIssues = listingContentIssues({ ...form, title, locationDisplay: title ? form.locationDisplay : '' }, { allowMissingLocation: true })
    if (contentIssues.length) throw new Error(contentIssues.join('\n'))
    if (!form.images.length && !newFiles.length) throw new Error('กรุณาแนบรูปบ้านก่อนสร้างลิงก์')
    if (form.images.length + newFiles.length > 15) throw new Error('รูปในประกาศรวมภาพหน้าปกต้องไม่เกิน 15 รูป')
    setSharing(true)
    try {
      const uploaded = []
      for (const file of newFiles) {
        let url = uploadedCompletionPhotos.current.get(file)
        if (!url) {
          url = await uploadPropertyImageWithProgress(file, id || 'completion-draft')
          uploadedCompletionPhotos.current.set(file, url)
        }
        uploaded.push(url)
      }
      const images = [...form.images, ...uploaded]
      const coverImageUrl = images.includes(form.coverImageUrl) ? form.coverImageUrl : uploaded[0] || images[0]
      const snapshot = { ...form, title, images, coverImageUrl }
      setForm(snapshot)
      setNewFiles([])
      setManualCoverSource(null)
      setManualCoverReady(false)
      return await createCompletionLink(snapshot, id, originalVersion.current)
    } finally { setSharing(false) }
  }

  const makeAnnouncementCover = async () => {
    if (!newFiles.length) return
    setCompressing(true)
    try {
      const source = manualCoverSource || newFiles[0]
      const cover = await renderCoverImage({ ...form, landAreaSqw: form.area === '' ? null : Number(form.area) / 4 }, { type: source.type, dataUrl: await fileToDataUrl(source) })
      const [file] = await compressUploadFiles([attachmentToFile(cover)])
      setManualCoverSource(source)
      setNewFiles(prev => [file, ...prev.slice(1)])
      update({ coverImageUrl: '' })
      setManualCoverReady(true)
    } catch (err) { alert(err.message) } finally { setCompressing(false) }
  }

  const removeNewFile = (index) => {
    if (index === 0) { setManualCoverSource(null); setManualCoverReady(false) }
    setNewFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const removeExistingImage = (index) => {
    const removedUrl = form.images[index]
    const remainingImages = form.images.filter((_, i) => i !== index)
    update({
      images: remainingImages,
      // ถ้าลบรูปที่เป็น coverImageUrl ให้ reset เป็นรูปแรก (หรือ null ถ้าไม่มีรูปเหลือ)
      coverImageUrl: form.coverImageUrl === removedUrl
        ? (remainingImages.length > 0 ? remainingImages[0] : '')
        : form.coverImageUrl,
    })
  }

  const handleRefreshNearbyPlaces = async () => {
    if (!isEdit || !id) {
      setNearbyStatusMessage('กรุณาบันทึกทรัพย์ก่อนจึงจะอัปเดตข้อมูลสถานที่สำคัญได้')
      return
    }
    if (form.lat == null || form.lng == null) {
      setNearbyStatusMessage('กรุณาระบุพิกัด Latitude/Longitude ก่อน')
      return
    }
    setRefreshingNearby(true)
    setNearbyStatusMessage('กำลังอัปเดตข้อมูลสถานที่สำคัญ…')
    try {
      const nearby = await fetchAndCacheNearbyPlaces(
        {
          id,
          lat: Number(form.lat),
          lng: Number(form.lng),
          mapUrl: form.mapUrl || '',
          nearbyPlaces: [],
        },
        { forceRefresh: true }
      )
      if (nearby.length > 0) {
        setNearbyStatusMessage(`อัปเดตข้อมูลแล้ว (${nearby.length} รายการ)`)
      } else {
        setNearbyStatusMessage('ไม่พบสถานที่สำคัญในระยะ 20 กม. หรือยังตั้งค่า API ไม่ครบ')
      }
    } catch {
      setNearbyStatusMessage('อัปเดตข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    } finally {
      setRefreshingNearby(false)
    }
  }

  const handleDelete = async () => {
    if (!isEdit || !id) return
    
    // Anyone can delete properties ( Admins see all, Agents see only their own in list)
    // No need to check permissions here anymore
    
    const confirmed = window.confirm(
      `คุณต้องการลบบ้าน/ทรัพย์นี้ใช่หรือไม่?\n\n"${form.title || '(ไม่มีชื่อ)'}"\n\nการดำเนินการนี้ไม่สามารถย้อนกลับได้ และรายการจะหายจากเว็บไซต์ทันที`
    )
    if (!confirmed) return
    setDeleting(true)
    try {
      await deletePropertyById(id, adminDb)
      try {
        await logActivity({
          action: 'property_delete',
          target: form.title || id,
          details: `ลบทรัพย์: ${form.displayId || form.propertyId || id}`,
          currentUser: user,
        })
      } catch (e) {
        console.error('[PropertyForm] Failed to log activity:', e)
      }
      navigate('/sps-internal-admin/properties', { replace: true })
    } catch (err) {
      console.error(err)
      alert('ลบไม่สำเร็จ: ' + (err?.message || err))
    } finally {
      setDeleting(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    // Anyone can edit properties ( Admins see all, Agents see only their own in list)
    // No need to check permissions here anymore

    if (aiReview && (!aiReviewed || !form.type || !form.listingType ||
      (form.type !== 'SPS-LD-ID' && (form.bedrooms === '' || form.bathrooms === '')))) {
      alert('กรุณาตรวจข้อมูลจาก AI เลือกประเภทการดีล เติมจำนวนห้องที่ยังว่าง และยืนยันการตรวจข้อมูลก่อนบันทึก')
      return
    }

    if (form.images.length + newFiles.length > 15) {
      alert('รูปในประกาศรวมภาพหน้าปกต้องไม่เกิน 15 รูป')
      return
    }

    const contentIssues = listingContentIssues(form)
    if (contentIssues.length) {
      alert(contentIssues.join('\n'))
      return
    }

    // ตรวจสอบว่าเลือกพื้นที่แล้วหรือยัง
    if (!form.locationDisplay.trim() || !form.location.province) {
      alert('กรุณาเลือกพื้นที่ (จังหวัด/อำเภอ/ตำบล) ก่อนบันทึก')
      return
    }

    if (form.priceMax !== '' && Number(form.priceMax) < Number(form.price)) {
      alert('ราคาสูงสุดต้องไม่น้อยกว่าราคาเริ่มต้น')
      return
    }

    const groupProblems = groupIssues(form)
    if (groupProblems.length) {
      alert(groupProblems.join('\n'))
      return
    }
    const groups = buildGroups({
      main: { label: form.locationLabel, locationDisplay: form.locationDisplay, ...form.location, mapUrl: form.mapUrl, lat: form.lat, lng: form.lng },
      mainVariant: { label: form.variantLabel, type: form.type, price: form.price, priceMax: form.priceMax, bankPrice: form.bankPrice, bedrooms: form.bedrooms, bathrooms: form.bathrooms, landAreaSqw: form.area === '' ? null : Number(form.area) / 4, usableAreaSqm: form.usableAreaSqm },
      extraLocations: form.extraLocations,
      extraVariants: form.extraVariants,
    })

    let propertyIdTrimmed = String(form.displayId || form.propertyId || '').trim().toUpperCase()
    if (!propertyIdTrimmed && !isEdit) {
      propertyIdTrimmed = generatePropertyID(form.type, allProperties)
    }
    if (propertyIdTrimmed && checkPropertyIdDuplicate(propertyIdTrimmed, id, allProperties)) {
      alert('รหัสทรัพย์นี้มีอยู่ในระบบแล้ว กรุณาใช้รหัสอื่นหรือปล่อยว่างเพื่อสร้างรหัสอัตโนมัติ')
      return
    }
    setSaving(true)
    const price = Number(form.price) || 0
    const area = Number(form.area) || 0

    const locationDisplayForTags = (committedLocationDisplay || '').trim()

    // Prepare property data for auto-tag generation
    const propertyDataForTags = {
      propertyId: propertyIdTrimmed || null,
      type: form.type,
      locationDisplay: locationDisplayForTags,
      nearbyPlace: form.nearbyPlace || [],
      listingType: form.listingType || (form.isRental ? 'rent' : 'sale'),
      subListingType: form.subListingType || null,
      directInstallment: form.directInstallment || form.subListingType === 'installment_only',
      availability: form.availability || 'available',
      status: form.status || form.availability || 'available', // Backward compatibility
      propertyCondition: form.propertyCondition || null,
      propertySubStatus: form.propertySubStatus || form.propertyCondition || null, // Backward compatibility
      price,
    }

    // Generate auto tags
    const autoTags = generateAutoTags(propertyDataForTags)

    // Clean customTags: filter out empty strings
    const cleanedCustomTags = Array.isArray(form.customTags) ? form.customTags.filter((tag) => tag && tag.trim()) : []

    // Merge custom tags with auto-generated tags (remove duplicates)
    const mergedTags = mergeTags(cleanedCustomTags, autoTags)

    const payload = {
      title: form.title.trim(),
      // With several house types the card price is the range across all of them.
      price: groups.variants ? groups.price : price,
      priceMax: groups.variants ? groups.priceMax : (form.priceMax === '' ? null : Number(form.priceMax)),
      locations: groups.locations,
      variants: groups.variants,
      types: groups.variants ? groups.types : null,
      propertyId: propertyIdTrimmed || null,
      displayId: propertyIdTrimmed || null,
      type: form.type,
      location: form.location,
      locationDisplay: form.locationDisplay.trim(),
      bedrooms: Number(form.bedrooms) || 0,
      bathrooms: Number(form.bathrooms) || 0,
      area: aiReview && form.area === '' ? null : area,
      usableAreaSqm: form.usableAreaSqm === '' ? null : Number(form.usableAreaSqm),
      description: form.description.trim(),
      agentContact: form.agentContact,
      featured: form.featured,
      isRental: form.isRental,
      directInstallment: form.directInstallment,
      hotDeal: form.hotDeal,
      listingType: form.listingType || (form.isRental ? 'rent' : 'sale'),
      subListingType: form.subListingType || null, // บันทึก subListingType
      propertyCondition: form.propertyCondition || null,
      availability: form.availability || 'available',
      status: form.availability || form.status || 'available', // Keep legacy readers in sync
      propertySubStatus: form.propertySubStatus || form.propertyCondition || null, // Keep for backward compatibility
      showPrice: form.showPrice !== false,
      commissionRate: form.commissionRate ? Number(form.commissionRate) : null,
      bankPrice: form.bankPrice ? Number(String(form.bankPrice).replace(/,/g, '')) : null,
      customTags: mergedTags, // Use merged tags (custom + auto-generated)
      project: (form.project || '').trim() || null,
      coverImageUrl: form.coverImageUrl || null, // บันทึก coverImageUrl
      mapUrl: (form.mapUrl || '').trim(),
      lat: form.lat ? Number(form.lat) : null,
      lng: form.lng ? Number(form.lng) : null,
      nearbyPlace: form.nearbyPlace || [],
    }
    // member (ทีมงาน) ลงประกาศใหม่ หรือเปิดประกาศที่ยังไม่อนุมัติให้ขึ้นเว็บ ต้องรอแอดมินอนุมัติก่อน
    const needsApproval = userRole === 'member' && isLiveListing(payload) && !(isEdit && originalLive)
    if (needsApproval) {
      payload.availability = 'pending'
      payload.status = 'pending'
    }
    const listPath = userRole === 'member' ? '/sps-internal-admin/my-properties' : '/sps-internal-admin/properties'

    let imageUrls = [...(form.images || [])]
    const totalNew = newFiles.length

    try {
      // เริ่มแสดง Progress (Simulated 0% -> 70% สำหรับขั้นตอนบันทึกข้อมูล)
      progressLoader.startLoading('กำลังบันทึกข้อมูล…', { simulated: true })

      if (isEdit) {
        if (totalNew > 0) {
          progressLoader.setStatus('กำลังอัปโหลดรูปภาพ…', '')
          for (let i = 0; i < newFiles.length; i++) {
            const file = newFiles[i]
            progressLoader.setStatus('กำลังอัปโหลดรูปภาพ…', `${i + 1}/${totalNew}`)
            const url = await uploadPropertyImageWithProgress(file, id, (p) => {
              const segment = 100 / totalNew
              const overall = 70 + (i * segment) + (p / 100) * segment
              progressLoader.updateProgress(overall)
            })
            imageUrls.push(url)
          }
        }
        payload.images = imageUrls
        // ถ้า coverImageUrl เป็น URL.createObjectURL (ยังไม่ได้อัปโหลด) ให้หา URL ที่ถูกต้อง
        if (form.coverImageUrl && form.coverImageUrl.startsWith('blob:')) {
          // ถ้า coverImageUrl เป็น blob URL (รูปใหม่) ให้ใช้รูปแรกที่อัปโหลดแล้ว
          payload.coverImageUrl = imageUrls.length > 0 ? imageUrls[imageUrls.length - newFiles.length] : null
        } else {
          // ถ้า coverImageUrl เป็น URL ที่มีอยู่แล้ว ให้ใช้ตามเดิม
          payload.coverImageUrl = form.coverImageUrl && imageUrls.includes(form.coverImageUrl) ? form.coverImageUrl : (imageUrls.length > 0 ? imageUrls[0] : null)
        }
        await updatePropertyById(id, payload, adminDb)
        // Activity Log: แก้ไขทรัพย์ (รวมเปรียบเทียบราคา)
        const oldPrice = originalPrice.current ?? 0
        const newPrice = payload.price
        const priceDetails =
          oldPrice !== newPrice && (oldPrice > 0 || newPrice > 0)
            ? `Price: ${(oldPrice / 1_000_000).toFixed(1)}M -> ${(newPrice / 1_000_000).toFixed(1)}M`
            : totalNew > 0
              ? `เพิ่มรูปภาพ ${totalNew} รูป`
              : 'อัปเดตข้อมูล'
        const userForLog = user ? { email: user.email, role: userRole || 'member' } : null
        if (userForLog?.email) {
          try {
            await logActivity({
              action: oldPrice !== newPrice ? 'UPDATE_PRICE' : 'UPDATE_PROPERTY',
              target: payload.title,
              details: priceDetails,
              currentUser: userForLog,
            })
          } catch (e) {
            console.error('[PropertyForm] Failed to log activity:', e)
          }
        }
        progressLoader.updateProgress(100)
        progressLoader.stopLoading()
        if (id && (payload.lat != null) && (payload.lng != null)) {
          fetchAndCacheNearbyPlaces({
            id,
            lat: payload.lat,
            lng: payload.lng,
            mapUrl: payload.mapUrl,
          }).catch(() => { })
        }
        if (needsApproval) alert('บันทึกแล้ว ประกาศจะขึ้นเว็บหลังแอดมินอนุมัติ')
        navigate(listPath)
      } else {
        const newId = await createProperty({
          ...payload,
          images: [],
          createdBy: user?.uid || null,
        }, adminDb)
        if (totalNew > 0) {
          progressLoader.setStatus('กำลังอัปโหลดรูปภาพ…', '')
          for (let i = 0; i < newFiles.length; i++) {
            const file = newFiles[i]
            progressLoader.setStatus('กำลังอัปโหลดรูปภาพ…', `${i + 1}/${totalNew}`)
            const url = await uploadPropertyImageWithProgress(file, newId, (p) => {
              const segment = 100 / totalNew
              const overall = 70 + (i * segment) + (p / 100) * segment
              progressLoader.updateProgress(overall)
            })
            imageUrls.push(url)
          }
          // ตั้งค่า coverImageUrl: ใช้รูปแรกที่อัปโหลดแล้ว
          await updatePropertyById(newId, {
            images: imageUrls,
            coverImageUrl: imageUrls.length > 0 ? imageUrls[0] : null,
          }, adminDb)
        } else {
          if (form.coverImageUrl) {
            await updatePropertyById(newId, { coverImageUrl: form.coverImageUrl }, adminDb)
          }
        }
        // Activity Log: เพิ่มทรัพย์ใหม่
        const userForLog = user ? { email: user.email, role: userRole || 'member' } : null
        if (userForLog?.email) {
          try {
            await logActivity({
              action: 'CREATE_PROPERTY',
              target: payload.title,
              details: payload.isRental
                ? `ราคา ${Number(payload.price).toLocaleString('th-TH')} บาท/เดือน`
                : `ราคา ${(payload.price / 1_000_000).toFixed(1)} ล้าน บาท`,
              currentUser: userForLog,
            })
          } catch (e) {
            console.error('[PropertyForm] Failed to log activity:', e)
          }
        }
        progressLoader.updateProgress(100)
        progressLoader.stopLoading()
        if (newId && (payload.lat != null) && (payload.lng != null)) {
          fetchAndCacheNearbyPlaces({
            id: newId,
            lat: payload.lat,
            lng: payload.lng,
            mapUrl: payload.mapUrl,
          }).catch(() => { })
        }
        if (needsApproval) alert('ส่งประกาศแล้ว ประกาศจะขึ้นเว็บหลังแอดมินอนุมัติ ดูสถานะได้ที่ "ประกาศของฉัน"')
        navigate(listPath)
      }
    } catch (err) {
      console.error(err)
      progressLoader.stopLoading()
      alert('บันทึกไม่สำเร็จ: ' + (err?.message || 'Unknown error'))
    } finally {
      setSaving(false)
      setUploadingFiles([])
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-slate-600">กำลังโหลด…</p>
      </div>
    )
  }

  if (permissionDenied) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
          <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m0 0v2m0-2h2m-2 0H10m4-6V9a4 4 0 10-8 0v2m-2 0h12a2 2 0 012 2v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6a2 2 0 012-2z" />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-slate-800 mb-2">คุณไม่มีสิทธิ์แก้ไขทรัพย์นี้</h2>
        <p className="text-slate-500 mb-6">ทรัพย์นี้ไม่ได้สร้างโดยคุณ คุณสามารถดูได้อย่างเดียว</p>
        <Link
          to="/sps-internal-admin/properties"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 text-white font-semibold hover:bg-blue-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          กลับไปรายการทรัพย์
        </Link>
      </div>
    )
  }

  return (
    <>
      {progressLoader.isActive && (
        <ModernProgressLoader
          progress={progressLoader.progress}
          status={progressLoader.status}
          subStatus={progressLoader.subStatus}
        />
      )}
      <div className="mx-auto max-w-5xl">
        {/* Back Button / Breadcrumb */}
        <Link
          to="/sps-internal-admin/properties"
          className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-900 mb-6 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>ย้อนกลับรายการทรัพย์สิน</span>
        </Link>
        {!isEdit && <div className="mb-4 flex flex-wrap items-center gap-3">
          <label htmlFor="property-prepared-draft" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-900">นำเข้าข้อมูลที่เตรียมไว้พร้อมรูป</label>
          <input id="property-prepared-draft" type="file" accept="application/json,.json" className="sr-only" disabled={compressing || sharing || Boolean(completionLink)} onChange={importPreparedDraft} />
          <span className="text-xs text-slate-500">จับคู่ข้อมูลกับชื่อช่อง ราคา หน่วยพื้นที่ และรูปภาพให้ในครั้งเดียว</span>
        </div>}
        <h1 className="text-2xl font-bold text-blue-900 mb-6">
          {isEdit ? 'แก้ไขทรัพย์' : 'เพิ่มทรัพย์'}
        </h1>
        {['admin', 'super_admin', 'agent'].includes(userRole) && <PropertyCompletionLink onCreate={prepareCompletionLink} link={completionLink} onLinkChange={setCompletionLink} disabled={saving || compressing || deleting || sharing} />}
        {isEdit && <PropertyQuotation property={form} newFiles={newFiles} />}
        {aiImportError && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{aiImportError} <Link to="/sps-internal-admin/ai-property" className="underline">กลับไปหน้าผู้ช่วย AI</Link></div>}
        {aiReview && <div className="mb-5 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <p><strong>นำเข้าจาก AI แล้ว · ยังไม่ได้บันทึกทรัพย์</strong></p>
          {aiReview.coverGenerated && <p className="font-medium">เตรียมภาพหน้าปกพร้อมข้อความประกาศไว้เป็นรูปแรกแล้ว พร้อมรูปต้นฉบับ {aiReview.originalPhotoCount} รูป</p>}
          <p>ตรวจข้อมูล ทำเล และสถานะอีกครั้ง ช่องที่ AI ไม่ทราบจะเว้นว่างไว้ สถานะเริ่มต้นเป็นรออนุมัติ</p>
          {aiReview.questions?.length > 0 && <ul className="list-disc pl-5">{aiReview.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>}
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={aiReviewed} onChange={e => setAiReviewed(e.target.checked)} />ฉันตรวจราคา จำนวนห้อง พื้นที่ รูปภาพ และสถานะทรัพย์แล้ว</label>
          <Link to="/sps-internal-admin/ai-property" className="inline-block underline">กลับไปคุยกับ AI / เตรียมแบบบ้านถัดไป</Link>
        </div>}
        <form onSubmit={handleSubmit} className="property-form space-y-6">
          <fieldset disabled={sharing || Boolean(completionLink)} className="min-w-0 space-y-6 disabled:opacity-60">
          <p className="text-sm text-slate-500">กรอกข้อมูลบ้าน ทำเล และรูปภาพ · ช่องที่มี * จำเป็นต้องระบุ</p>
          <div className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 md:grid-cols-2">
            <h2 className="form-section-title md:col-span-2">ข้อมูลทรัพย์</h2>
            <div>
              <label htmlFor="property-code" className="block text-sm font-medium text-slate-700 mb-1">รหัสทรัพย์</label>
              <input id="property-code"
                type="text"
                value={form.displayId}
                onChange={(e) => {
                  setDisplayIdManuallyEdited(true)
                  update({ displayId: e.target.value })
                }}
                className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                placeholder="เช่น SPS-TH-1CLASS-001 (เว้นว่างเพื่อสร้างอัตโนมัติ)"
              />
              <p className="text-xs text-slate-500 mt-1">ระบบสร้างรหัสให้อัตโนมัติ เปลี่ยนได้เมื่อจำเป็น</p>
            </div>
            <div>
              <label htmlFor="property-title" className="block text-sm font-medium text-slate-700 mb-1">ชื่อประกาศ *</label>
              <input id="property-title"
                type="text"
                value={form.title}
                onChange={(e) => update({ title: e.target.value })}
                required
                className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                placeholder="เช่น คอนโดหรู ใกล้ BTS อารีย์"
              />
            </div>
            <div className="md:col-span-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p>ชื่อประกาศต้องไม่มีชื่อโครงการ และลงท้ายด้วยทำเล โดยเก็บชื่อโครงการในช่องแยก</p>
              <button type="button" className="mt-2 min-h-11 font-semibold text-blue-800 underline" onClick={() => update({ title: normalizeListingTitle(form.title, form.project, form.locationDisplay, form.location) })}>ปรับชื่อประกาศตามทำเลที่กรอก</button>
            </div>
            <div className="min-w-0">
              <div>
                <label htmlFor="property-price" className="block text-sm font-medium text-slate-700 mb-1">ราคาหลังส่วนลด (บาท) *</label>
                <MoneyInput id="property-price" value={form.price} onValueChange={value => update({ price: value })} placeholder="เช่น 2,390,000" required />
                <div className="mt-3">
                  <label htmlFor="property-price-max" className="mb-1 block text-sm font-medium text-slate-700">ราคาหลังส่วนลดสูงสุดของแบบบ้าน (ถ้ามีหลายแปลง)</label>
                  <MoneyInput id="property-price-max" value={form.priceMax} onValueChange={value => update({ priceMax: value })} placeholder="เว้นว่างสำหรับบ้านราคาเดียว" error={form.priceMax !== '' && Number(form.priceMax) < Number(form.price) ? 'ต้องไม่น้อยกว่าราคาเริ่มต้น' : undefined} />
                </div>
                {form.priceMax !== '' && <p className="mt-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">ช่วงราคาแสดง: <strong>{formatPropertyPrice(form, form.showPrice === false)}</strong></p>}
              </div>
            </div>

            {/* ประเภท */}
            <div>
              <label htmlFor="property-type" className="block text-sm font-medium text-slate-700 mb-1">ประเภท *</label>
              <select id="property-type"
                value={form.type}
                onChange={(e) => handleTypeChange(e.target.value)}
                className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
              >
                {/* Fallback option for legacy types that are not in PROPERTY_TYPES */}
                {!PROPERTY_TYPES.some(pt => pt.id === form.type) && form.type && (
                  <option value={form.type}>{getPropertyLabel(form.type)}</option>
                )}
                {PROPERTY_TYPES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>

            {/* Listing Type (ประเภทการดีล) */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">ประเภทการดีล *</label>
              <div className="flex flex-wrap gap-3">
                {LISTING_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleListingTypeChange(opt.value)}
                    aria-pressed={form.listingType === opt.value}
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 transition ${form.listingType === opt.value
                      ? 'bg-blue-900 text-white border-blue-900 font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Conditional Fields based on listingType */}
            {form.listingType === 'sale' ? (
              <>
                {/* สภาพบ้าน (มือ 1/มือ 2) - แสดงเฉพาะเมื่อเลือก 'ซื้อ' */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">สภาพบ้าน *</label>
                  <div className="flex flex-wrap gap-3">
                    {PROPERTY_CONDITION_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => update({ propertyCondition: opt.value, propertySubStatus: opt.value })}
                        aria-pressed={form.propertyCondition === opt.value}
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 transition ${form.propertyCondition === opt.value
                          ? `${opt.color} border-blue-900 font-semibold`
                          : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* สถานะการขาย (ว่าง/ขายแล้ว) - แสดงเฉพาะเมื่อเลือก 'ซื้อ' */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">สถานะการขาย *</label>
                  {userRole === 'member' && !originalLive && (
                    <p className="-mt-1 mb-2 text-xs text-orange-700">ประกาศของทีมงานจะขึ้นเว็บหลังแอดมินอนุมัติ</p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {SALE_AVAILABILITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => update({ availability: opt.value, status: opt.value })}
                        aria-pressed={form.availability === opt.value}
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 transition ${form.availability === opt.value
                          ? `${opt.color} border-blue-900 font-semibold`
                          : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Sub-selection: เช่า หรือ ผ่อนตรง - แสดงเฉพาะเมื่อเลือก 'เช่า/ผ่อนตรง' */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">เลือกประเภท *</label>
                  <div className="flex flex-wrap gap-3">
                    {SUB_LISTING_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSubListingTypeChange(opt.value)}
                        aria-pressed={form.subListingType === opt.value}
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 transition ${form.subListingType === opt.value
                          ? 'bg-blue-900 text-white border-blue-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* สถานะการจอง (ว่าง/ติดจอง) - แสดงเฉพาะเมื่อเลือก 'เช่า/ผ่อนตรง' */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">สถานะการจอง *</label>
                  {userRole === 'member' && !originalLive && (
                    <p className="-mt-1 mb-2 text-xs text-orange-700">ประกาศของทีมงานจะขึ้นเว็บหลังแอดมินอนุมัติ</p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {RENT_AVAILABILITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => update({ availability: opt.value, status: opt.value })}
                        aria-pressed={form.availability === opt.value}
                        className={`min-h-12 px-4 py-2.5 rounded-xl border-2 transition ${form.availability === opt.value
                          ? `${opt.color} border-blue-900 font-semibold`
                          : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="flex flex-wrap gap-5 rounded-xl bg-slate-50 p-4 md:col-span-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.hotDeal}
                  onChange={(e) => update({ hotDeal: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span className="text-slate-700">Hot Deal</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showPrice !== false}
                  onChange={(e) => update({ showPrice: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span className="text-slate-700">แสดงราคาเต็มหน้าเว็บ</span>
              </label>
            </div>

            {/* Custom Tags Input */}
            <details className="rounded-xl border border-slate-200 p-4 md:col-span-2">
              <summary className="cursor-pointer text-sm font-medium text-blue-900">แท็กประกาศ · ช่วยค้นหาทรัพย์</summary>
              <label htmlFor="property-tags" className="block text-sm font-medium text-slate-700 mb-2">เพิ่มแท็ก</label>
              <div className="space-y-3">
                {/* Input for adding new tag */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    id="property-tags"
                    placeholder="พิมพ์แท็ก แล้วกด Enter เช่น ใกล้นิคม"
                    className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        const tagValue = e.target.value.trim()
                        if (tagValue) {
                          const currentTags = form.customTags || []
                          const normalizedTag = tagValue.toLowerCase()
                          const isDuplicate = currentTags.some(
                            (tag) => tag.toLowerCase() === normalizedTag
                          )
                          if (!isDuplicate) {
                            update({ customTags: [...currentTags, tagValue] })
                            e.target.value = ''
                          } else {
                            alert(`Tag "${tagValue}" มีอยู่แล้ว`)
                          }
                        }
                      }
                    }}
                  />
                </div>
                {/* Display existing tags */}
                {form.customTags && form.customTags.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.customTags.map((tag, index) => (
                      <span
                        key={index}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-900 rounded-md text-sm font-medium border border-blue-200"
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => {
                            update({
                              customTags: form.customTags.filter((_, i) => i !== index),
                            })
                          }}
                          className="ml-1 text-blue-600 hover:text-blue-800 transition-colors"
                          aria-label={`ลบ ${tag}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-2">
                แท็กจะช่วยค้นหาและแสดงจุดเด่นของบ้านบนหน้าเว็บ
              </p>
            </details>

            <div>
              <label htmlFor="property-project" className="block text-sm font-medium text-slate-700 mb-1">ระบบโครงการ</label>
              {existingProjects.length > 0 ? (
                <div className="space-y-3">
                  <select
                    id="property-project"
                    value={isCustomProject ? '__custom__' : (form.project || '')}
                    onChange={(e) => {
                      const value = e.target.value
                      if (value === '__custom__') {
                        setIsCustomProject(true)
                        update({ project: '' })
                      } else {
                        setIsCustomProject(false)
                        update({ project: value })
                      }
                    }}
                    className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 bg-white"
                  >
                    <option value="">-- ไม่มีโครงการ --</option>
                    {existingProjects.map((project) => (
                      <option key={project} value={project}>
                        {project}
                      </option>
                    ))}
                    <option value="__custom__">+ อื่น ๆ (ระบุเอง)</option>
                  </select>

                  {isCustomProject && (
                    <input
                      type="text"
                      value={form.project}
                      onChange={(e) => update({ project: e.target.value })}
                      aria-label="ชื่อโครงการใหม่"
                      placeholder="ระบุชื่อโครงการใหม่"
                      className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                      autoFocus
                    />
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  value={form.project}
                  onChange={(e) => update({ project: e.target.value })}
                  id="property-project"
                  placeholder="เช่น โครงการหมู่บ้านจัดสรร"
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              )}
              <p className="text-xs text-slate-500 mt-1">
                {existingProjects.length > 0
                  ? `มีโครงการในระบบ ${existingProjects.length} โครงการ`
                  : 'ระบุว่าบ้านหลังนี้อยู่โครงการใด (ถ้ามี)'
                }
              </p>
            </div>
            <div>
              <label htmlFor="property-location" className="block text-sm font-medium text-slate-700 mb-1">พื้นที่ (จังหวัด/อำเภอ/ตำบล) *</label>
              <LocationAutocomplete
                id="property-location"
                enableTypingAnimation={false}
                value={form.locationDisplay}
                onChange={(v) => {
                  update({ locationDisplay: v })
                  if (!v.trim()) setCommittedLocationDisplay('')
                }}
                onSelect={handleLocationSelect}
                placeholder="ค้นหาพื้นที่..."
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 md:col-span-2">
              <div>
                <label htmlFor="property-bedrooms" className="block text-sm font-medium text-slate-700 mb-1">ห้องนอน</label>
                <input id="property-bedrooms"
                  type="number"
                  min="0"
                  value={form.bedrooms}
                  onChange={(e) => update({ bedrooms: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              </div>
              <div>
                <label htmlFor="property-bathrooms" className="block text-sm font-medium text-slate-700 mb-1">ห้องน้ำ</label>
                <input id="property-bathrooms"
                  type="number"
                  min="0"
                  value={form.bathrooms}
                  onChange={(e) => update({ bathrooms: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              </div>
              <div>
                <label htmlFor="property-area" className="block text-sm font-medium text-slate-700 mb-1">พื้นที่ (ตร.ว.)</label>
                <input id="property-area"
                  type="number"
                  min="0"
                  step="0.1"
                  value={form.area !== '' && form.area != null ? String(Number(form.area) / 4) : ''}
                  onChange={(e) => update({ area: e.target.value ? String(Number((Number(e.target.value) * 4).toFixed(4))) : '' })}
                  placeholder="เช่น 25"
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              </div>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="property-usable-area" className="mb-1 block text-sm font-medium text-slate-700">พื้นที่ใช้สอย (ตร.ม.) — แยกจากพื้นที่ดิน</label>
              <input id="property-usable-area" type="number" min="0" step="0.1" value={form.usableAreaSqm} onChange={e => update({ usableAreaSqm: e.target.value })} placeholder="เว้นว่างเมื่อไม่มีข้อมูล" />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="property-description" className="block text-sm font-medium text-slate-700 mb-1">รายละเอียด</label>
              <textarea id="property-description"
                value={form.description}
                onChange={(e) => update({ description: e.target.value })}
                rows={6}
                className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                aria-describedby="property-description-rule"
                placeholder="อธิบายจุดเด่นและของแถม โดยไม่ใส่ราคาเต็มหรือราคาสุทธิ"
              />
            </div>
            <p id="property-description-rule" className="md:col-span-2 text-xs text-slate-500">รายละเอียดห้ามมีราคาเต็มหรือราคาสุทธิ หากต้องกล่าวถึงราคาให้ใช้ช่วงปกปิด เช่น 1.6x–1.9x ล้านบาท ตัวเลขเต็มให้กรอกในช่องราคาเท่านั้น</p>
            <div className="md:col-span-2">
              <label htmlFor="property-map" className="block text-sm font-medium text-slate-700 mb-1">ลิงก์ Google Maps (ถ้ามี)</label>
              <GoogleMapsInputWithPreview
                id="property-map"
                value={form.mapUrl}
                onChange={(url) => update({ mapUrl: url })}
                onCoordinatesChange={(coords) => update({ lat: coords?.lat ?? null, lng: coords?.lng ?? null })}
              />
            </div>
          </div>

          <PropertyGroupsEditor
            locationLabel={form.locationLabel}
            variantLabel={form.variantLabel}
            extraLocations={form.extraLocations}
            extraVariants={form.extraVariants}
            onChange={update}
          />

          {/* Map Coordinates */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
            <h3 className="form-section-title">ตำแหน่งบนแผนที่</h3>
            <p className="text-sm text-slate-600">
              กรอกพิกัดหรือคลิกบนแผนที่ด้านล่างเพื่อเลือกตำแหน่งอัตโนมัติ
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="property-latitude" className="block text-sm font-medium text-slate-700 mb-1">Latitude (ละติจูด)</label>
                <input id="property-latitude" min="-90" max="90" inputMode="decimal"
                  type="number"
                  step="any"
                  value={form.lat ?? ''}
                  onChange={(e) => update({ lat: e.target.value ? parseFloat(e.target.value) : null })}
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                  placeholder="เช่น 13.7563"
                />
              </div>
              <div>
                <label htmlFor="property-longitude" className="block text-sm font-medium text-slate-700 mb-1">Longitude (ลองจิจูด)</label>
                <input id="property-longitude" min="-180" max="180" inputMode="decimal"
                  type="number"
                  step="any"
                  value={form.lng ?? ''}
                  onChange={(e) => update({ lng: e.target.value ? parseFloat(e.target.value) : null })}
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                  placeholder="เช่น 100.5018"
                />
              </div>
            </div>
            <MapPicker
              lat={form.lat}
              lng={form.lng}
              onLocationSelect={({ lat, lng }) => {
                update({ lat, lng })
              }}
              className="mt-4"
            />
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleRefreshNearbyPlaces}
                disabled={refreshingNearby}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-blue-200 text-blue-800 bg-blue-50 hover:bg-blue-100 disabled:opacity-60 disabled:cursor-not-allowed transition"
              >
                <RefreshCw className={`h-4 w-4 ${refreshingNearby ? 'animate-spin' : ''}`} />
                อัปเดตข้อมูลสถานที่สำคัญ
              </button>
              <p className="text-xs text-slate-500 mt-2">
                ใช้สำหรับคำนวณระยะทางและเวลาเดินทางใหม่ (Driving)
              </p>
              {nearbyStatusMessage && (
                <p className="text-xs text-slate-600 mt-1">{nearbyStatusMessage}</p>
              )}
            </div>
          </div>

          {/* Images */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">รูปภาพทรัพย์</label>
                <p className="text-xs text-slate-500">คลิกที่ไอคอน ⭐ เพื่อตั้งเป็นภาพหน้าปก</p>
              </div>
              {/* ปุ่มดาวน์โหลด ZIP รวมรูปภาพและ Text */}
              {isEdit && (
                <PropertyExporter property={form} />
              )}
            </div>

            {newFiles.length > 0 && !aiReview?.coverGenerated && <div className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
              <p>ใช้รูปแรกเป็นหน้าปก และเพิ่มชื่อประกาศพร้อมทำเลโดยไม่แก้ภาพบ้านจริง</p>
              <button type="button" disabled={compressing} onClick={makeAnnouncementCover} className="mt-2 min-h-11 rounded-lg bg-blue-900 px-4 py-2 text-white">{manualCoverReady ? 'ทำภาพหน้าปกใหม่จากข้อความล่าสุด' : 'ใส่ข้อความประกาศบนรูปแรก'}</button>
              {manualCoverReady && <p className="mt-2">เตรียมหน้าปกแล้ว รูปแรกจะใช้เป็นภาพหน้าปกเมื่อบันทึก</p>}
            </div>}
            <div className="flex flex-wrap gap-3">
              {form.images.map((url, i) => {
                const isCoverImage = form.coverImageUrl === url || (!form.coverImageUrl && i === 0)
                return (
                  <div
                    key={i}
                    className={`relative group ${isCoverImage ? 'ring-4 ring-green-500 ring-offset-2' : ''}`}
                  >
                    <img
                      src={url}
                      alt=""
                      className={`w-24 h-24 object-cover rounded-lg ${isCoverImage ? 'opacity-90' : ''}`}
                    />
                    {/* Cover Image Badge */}
                    {isCoverImage && (
                      <div className="absolute top-1 left-1 bg-green-500 text-white text-xs px-1.5 py-0.5 rounded flex items-center gap-1">
                        <Star className="h-3 w-3 fill-white" />
                        <span>ภาพหน้าปก</span>
                      </div>
                    )}
                    {/* Set Cover Image Button */}
                    {!isCoverImage && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, coverImageUrl: url }))}
                        className="absolute top-1 left-1 bg-white/90 hover:bg-white text-slate-700 p-1.5 rounded shadow-sm opacity-0 group-hover:opacity-100 transition"
                        title="ตั้งเป็นภาพหน้าปก"
                      >
                        <Star className="h-4 w-4" />
                      </button>
                    )}
                    {/* Remove Image Button */}
                    {isEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          // ถ้าลบรูปที่เป็น coverImageUrl ให้ reset coverImageUrl
                          if (form.coverImageUrl === url) {
                            const remainingImages = form.images.filter((_, idx) => idx !== i)
                            setForm((prev) => ({
                              ...prev,
                              images: remainingImages,
                              coverImageUrl: remainingImages.length > 0 ? remainingImages[0] : '',
                            }))
                          } else {
                            removeExistingImage(i)
                          }
                        }}
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )
              })}
              {newFiles.map((file, i) => {
                const fileUrl = URL.createObjectURL(file)
                const isCoverImage = form.coverImageUrl === fileUrl
                return (
                  <div
                    key={`new-${i}`}
                    className={`relative group ${isCoverImage ? 'ring-4 ring-green-500 ring-offset-2' : ''}`}
                  >
                    <img
                      src={fileUrl}
                      alt=""
                      className={`w-24 h-24 object-cover rounded-lg ${isCoverImage ? 'opacity-90' : ''}`}
                    />
                    {/* Cover Image Badge */}
                    {isCoverImage && (
                      <div className="absolute top-1 left-1 bg-green-500 text-white text-xs px-1.5 py-0.5 rounded flex items-center gap-1">
                        <Star className="h-3 w-3 fill-white" />
                        <span>ภาพหน้าปก</span>
                      </div>
                    )}
                    {/* Set Cover Image Button */}
                    {!isCoverImage && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, coverImageUrl: fileUrl }))}
                        className="absolute top-1 left-1 bg-white/90 hover:bg-white text-slate-700 p-1.5 rounded shadow-sm opacity-0 group-hover:opacity-100 transition"
                        title="ตั้งเป็นภาพหน้าปก"
                      >
                        <Star className="h-4 w-4" />
                      </button>
                    )}
                    {/* Remove Image Button */}
                    <button
                      type="button"
                      onClick={() => {
                        // ถ้าลบรูปที่เป็น coverImageUrl ให้ reset coverImageUrl
                        if (form.coverImageUrl === fileUrl) {
                          const remainingNewFiles = newFiles.filter((_, idx) => idx !== i)
                          const remainingImages = form.images
                          setForm((prev) => ({
                            ...prev,
                            coverImageUrl: remainingImages.length > 0 ? remainingImages[0] : '',
                          }))
                          setNewFiles(remainingNewFiles)
                        } else {
                          removeNewFile(i)
                        }
                      }}
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )
              })}
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 text-slate-700 cursor-pointer hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed">
              <ImagePlus className="h-5 w-5" />
              {compressing ? 'กำลังบีบอัดรูปภาพ…' : 'เลือกไฟล์รูปจากเครื่อง'}
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileSelect}
                disabled={compressing}
                className="hidden"
              />
            </label>
            {compressing && (
              <p className="text-sm text-slate-500 mt-2">กำลังย่อรูปก่อนเพิ่มในประกาศ · เพิ่มได้ไม่เกิน 15 รูปรวมหน้าปก…</p>
            )}
          </div>



          <details className="rounded-xl border border-slate-200 bg-white p-5">
            <summary className="min-h-11 cursor-pointer font-semibold text-blue-900">ข้อมูลประกอบการขาย · ค่าคอมมิชชั่นและราคาประเมิน</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="property-commission" className="block text-sm font-medium text-slate-700 mb-1">ค่าคอมมิชชั่น (%)</label>
                <input id="property-commission" inputMode="decimal"
                  type="text"
                  value={form.commissionRate}
                  onChange={(e) => {
                    const rawValue = e.target.value.replace(/,/g, '')
                    if (rawValue === '' || /^\d*\.?\d*$/.test(rawValue)) {
                      update({ commissionRate: rawValue })
                    }
                  }}
                  placeholder="เช่น 3"
                  className="w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              </div>
            {/* ราคาหน้าสัญญา */}
            <div>
              <label htmlFor="property-bankPrice" className="block text-sm font-medium text-slate-700 mb-1">ราคาหน้าสัญญา / ราคาประเมิน (บาท)</label>
              <p className="mb-2 text-xs text-slate-500">กรอกราคาก่อนหักส่วนลด ส่วนราคาหลังส่วนลดใช้ในช่องราคาประกาศ</p>
              <MoneyInput id="property-bankPrice" value={form.bankPrice} onValueChange={value => update({ bankPrice: value })} placeholder="เช่น 2,500,000" />
            </div>

            </div>
          </details>

          <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 rounded-lg bg-yellow-400 text-yellow-900 font-semibold hover:bg-yellow-500 disabled:opacity-50"
            >
              {saving ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/sps-internal-admin/properties')}
              disabled={saving || deleting}
              className="px-6 py-3 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              ยกเลิก
            </button>
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving || deleting}
                className="ml-auto px-6 py-3 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? 'กำลังลบ…' : 'ลบบ้าน'}
              </button>
            )}
          </div>
          </fieldset>
        </form>
      </div>
    </>
  )
}
