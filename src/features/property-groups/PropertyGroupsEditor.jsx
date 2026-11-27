import { useId } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import LocationAutocomplete from '../../components/LocationAutocomplete'
import MoneyInput from '../../components/ui/MoneyInput'
import { PROPERTY_TYPES } from '../../constants/propertyTypes'
import { emptyLocation, emptyVariant } from '../../lib/propertyGroups'

const input = 'w-full px-4 py-3 border border-slate-200 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-900/20'
const card = 'rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3'

function Field({ label, children, htmlFor, className = '' }) {
  return <div className={className}><label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>{children}</div>
}

function RowHeader({ title, onRemove, removeLabel }) {
  return <div className="flex items-center justify-between gap-2">
    <h4 className="font-semibold text-slate-800">{title}</h4>
    <button type="button" onClick={onRemove} aria-label={removeLabel} className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"><Trash2 size={16} />ลบ</button>
  </div>
}

function AddButton({ onClick, children }) {
  return <button type="button" onClick={onClick} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-blue-300 px-4 text-sm font-medium text-blue-900 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><Plus size={16} />{children}</button>
}

function LocationRow({ index, value, onChange, onRemove }) {
  const id = useId()
  const set = patch => onChange({ ...value, ...patch })
  return <div className={card}>
    <RowHeader title={`ทำเลที่ ${index + 2}`} onRemove={onRemove} removeLabel={`ลบทำเลที่ ${index + 2}`} />
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Field label="ชื่อเรียกทำเล (ถ้ามี เช่น PP26)" htmlFor={`${id}-label`}><input id={`${id}-label`} className={input} value={value.label} onChange={e => set({ label: e.target.value })} /></Field>
      <Field label="พื้นที่ (จังหวัด/อำเภอ/ตำบล) *" htmlFor={`${id}-area`}>
        <LocationAutocomplete id={`${id}-area`} enableTypingAnimation={false} value={value.locationDisplay}
          onChange={v => set({ locationDisplay: v, ...(v.trim() ? {} : { province: '', district: '', subDistrict: '' }) })}
          onSelect={loc => loc && set({ locationDisplay: loc.displayName || '', province: loc.province ?? '', district: loc.district ?? '', subDistrict: loc.subDistrict ?? '' })}
          placeholder="ค้นหาพื้นที่…" />
        {value.locationDisplay && !value.subDistrict && <p className="mt-1 text-xs text-amber-700">กรุณาเลือกจากรายการค้นหา</p>}
      </Field>
      <Field label="ลิงก์ Google Maps (ถ้ามี — ไม่มีจะแสดงแผนที่ระดับตำบล)" htmlFor={`${id}-map`} className="md:col-span-2">
        <input id={`${id}-map`} className={input} inputMode="url" autoComplete="off" value={value.mapUrl} onChange={e => set({ mapUrl: e.target.value, lat: null, lng: null })} placeholder="https://maps.app.goo.gl/…" />
      </Field>
    </div>
  </div>
}

function VariantRow({ index, value, onChange, onRemove }) {
  const id = useId()
  const set = patch => onChange({ ...value, ...patch })
  const numberField = (key, label, step = '1') => <Field label={label} htmlFor={`${id}-${key}`}>
    <input id={`${id}-${key}`} className={input} type="number" min="0" step={step} inputMode="decimal" value={value[key]} onChange={e => set({ [key]: e.target.value })} />
  </Field>
  return <div className={card}>
    <RowHeader title={`แบบบ้านที่ ${index + 2}`} onRemove={onRemove} removeLabel={`ลบแบบบ้านที่ ${index + 2}`} />
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="ชื่อแบบ (เช่น Type B)" htmlFor={`${id}-label`}><input id={`${id}-label`} className={input} value={value.label} onChange={e => set({ label: e.target.value })} /></Field>
      <Field label="ประเภททรัพย์ *" htmlFor={`${id}-type`}>
        <select id={`${id}-type`} className={input} value={value.type} onChange={e => set({ type: e.target.value })}>
          <option value="">เลือกประเภท…</option>
          {PROPERTY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </Field>
      <Field label="ราคาต่ำสุด (บาท) *" htmlFor={`${id}-price`}><MoneyInput id={`${id}-price`} value={value.price} onValueChange={v => set({ price: v })} placeholder="เช่น 2,390,000" /></Field>
      <Field label="ราคาสูงสุด (ถ้ามี)" htmlFor={`${id}-price-max`}><MoneyInput id={`${id}-price-max`} value={value.priceMax} onValueChange={v => set({ priceMax: v })} /></Field>
      <Field label="ราคาก่อนส่วนลด / ประเมิน" htmlFor={`${id}-bank`}><MoneyInput id={`${id}-bank`} value={value.bankPrice} onValueChange={v => set({ bankPrice: v })} /></Field>
      {numberField('bedrooms', 'ห้องนอน')}
      {numberField('bathrooms', 'ห้องน้ำ')}
      {numberField('landAreaSqw', 'ที่ดิน (ตร.ว.)', '0.1')}
      {numberField('usableAreaSqm', 'พื้นที่ใช้สอย (ตร.ม.)', '0.1')}
    </div>
  </div>
}

/** Extra locations and house types for one listing. The main form fields are location 1 and type 1. */
export default function PropertyGroupsEditor({ locationLabel, variantLabel, extraLocations, extraVariants, onChange }) {
  const id = useId()
  const replace = (key, list) => onChange({ [key]: list })
  return <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-6">
    <div>
      <h3 className="form-section-title">หลายทำเล / หลายแบบบ้าน</h3>
      <p className="text-sm text-slate-600">ข้อมูลด้านบนคือทำเลที่ 1 และแบบบ้านที่ 1 ถ้าโครงการเดียวกันมีหลายทำเลหรือหลายแบบ ให้เพิ่มที่นี่ ประกาศจะยังเป็นทรัพย์เดียว ราคาบนการ์ดจะเป็นช่วงต่ำสุด–สูงสุดของทุกแบบ</p>
    </div>

    <section aria-labelledby={`${id}-loc`} className="space-y-3">
      <h4 id={`${id}-loc`} className="font-semibold text-slate-800">ทำเล</h4>
      <Field label="ชื่อเรียกทำเลที่ 1 (ถ้ามี เช่น PP25)" htmlFor={`${id}-loc-label`}><input id={`${id}-loc-label`} className={input} value={locationLabel} onChange={e => onChange({ locationLabel: e.target.value })} /></Field>
      {extraLocations.map((l, i) => <LocationRow key={i} index={i} value={l}
        onChange={v => replace('extraLocations', extraLocations.map((x, j) => j === i ? v : x))}
        onRemove={() => replace('extraLocations', extraLocations.filter((_, j) => j !== i))} />)}
      <AddButton onClick={() => replace('extraLocations', [...extraLocations, emptyLocation()])}>เพิ่มทำเล</AddButton>
    </section>

    <section aria-labelledby={`${id}-var`} className="space-y-3">
      <h4 id={`${id}-var`} className="font-semibold text-slate-800">แบบบ้าน</h4>
      <Field label="ชื่อแบบบ้านที่ 1 (ถ้ามี เช่น Type A)" htmlFor={`${id}-var-label`}><input id={`${id}-var-label`} className={input} value={variantLabel} onChange={e => onChange({ variantLabel: e.target.value })} /></Field>
      {extraVariants.map((v, i) => <VariantRow key={i} index={i} value={v}
        onChange={nv => replace('extraVariants', extraVariants.map((x, j) => j === i ? nv : x))}
        onRemove={() => replace('extraVariants', extraVariants.filter((_, j) => j !== i))} />)}
      <AddButton onClick={() => replace('extraVariants', [...extraVariants, emptyVariant()])}>เพิ่มแบบบ้าน</AddButton>
    </section>
  </div>
}
