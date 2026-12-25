import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowLeft, ArrowUp, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Ellipsis, Inbox, Lock, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { ROLE, type Tone } from '../lib/labels'
import { TONE } from '../lib/colors'
import { fNum, norm } from '../lib/format'
import { allowedRoles, can, type Perm } from '../store/perm'
import { useWms } from '../store/wms'
import { useUi } from '../store/ui'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

type Variant = 'primary' | 'action' | 'outline' | 'ghost' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-navy text-white hover:bg-navy-2',
  action: 'bg-act text-white hover:bg-act-2',
  outline: 'bg-white text-ink border border-line-2 hover:bg-slate-50 hover:border-slate-400',
  ghost: 'text-sub hover:bg-slate-100 hover:text-ink',
  danger: 'bg-white text-red-700 border border-red-300 hover:bg-red-50',
}
export function Button({ icon: Icon, children, variant = 'outline', size = 'md', perm, disabled, title, className, ...rest }: {
  icon?: LucideIcon; variant?: Variant; size?: 'sm' | 'md' | 'lg'; perm?: Perm
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const role = useWms((x) => x.s.role)
  const denied = !!perm && !can(role, perm)
  const tip = denied ? `Cần vai trò: ${allowedRoles(perm!).map((r) => ROLE[r].name).join(', ')}` : title
  const I = denied ? Lock : Icon
  return (
    <button type="button" disabled={disabled || denied} title={tip} className={cx(
      'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-50',
      size === 'sm' ? 'h-8 text-xs' : size === 'lg' ? 'h-12 text-base' : 'h-10 text-sm', children ? (size === 'sm' ? 'px-2.5' : size === 'lg' ? 'px-5' : 'px-3.5') : size === 'sm' ? 'w-8' : size === 'lg' ? 'w-12' : 'w-10', VARIANT[variant], className)} {...rest}>
      {I && <I size={size === 'sm' ? 14 : children ? 16 : 18} strokeWidth={2} aria-hidden />}
      {children}
    </button>
  )
}

export function Card({ title, sub, actions, children, className, pad = true }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('min-w-0 rounded-xl border border-line bg-white shadow-card', className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {sub && <p className="text-xs text-mute">{sub}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children && <div className={pad ? 'p-4' : ''}>{children}</div>}
    </section>
  )
}

/** Phần chi tiết thu gọn: chỉ mở khi người dùng cần xem. */
export function More({ label, children, open, className, pad = true }: { label: ReactNode; children: ReactNode; open?: boolean; className?: string; pad?: boolean }) {
  return (
    <details open={open} className={cx('group min-w-0 rounded-xl border border-line bg-white', className)}>
      <summary className="flex min-h-11 list-none items-center justify-between gap-3 px-4 py-2 font-medium text-sub hover:text-ink [&::-webkit-details-marker]:hidden"><span className="min-w-0">{label}</span><ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden /></summary>
      <div className={cx('border-t border-line', pad && 'p-4')}>{children}</div>
    </details>
  )
}
export interface MenuItem { icon?: LucideIcon; label: string; onClick: () => void; perm?: Perm; danger?: boolean; disabled?: boolean }
/** Nút "Thêm": gom các thao tác ít dùng để màn hình chỉ còn một nút chính. */
export function Menu({ items, label = 'Thêm', icon: Icon = Ellipsis }: { items: (MenuItem | false | null | undefined | '')[]; label?: string; icon?: LucideIcon }) {
  const role = useWms((x) => x.s.role)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', f); document.addEventListener('keydown', f)
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', f) }
  }, [open])
  const list = items.filter(Boolean) as MenuItem[]
  if (!list.length) return null
  return (
    <div ref={box} className="relative">
      <Button icon={Icon} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</Button>
      {open && (
        <div role="menu" className="anim-pop absolute top-11 right-0 z-30 min-w-60 rounded-xl border border-line bg-white p-1.5 shadow-pop">
          {list.map((m) => { const no = !!m.perm && !can(role, m.perm); const I = no ? Lock : m.icon; return (
            <button key={m.label} type="button" role="menuitem" disabled={m.disabled || no} title={no ? `Cần vai trò: ${allowedRoles(m.perm!).map((r) => ROLE[r].name).join(', ')}` : undefined} onClick={() => { setOpen(false); m.onClick() }}
              className={cx('flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left whitespace-nowrap hover:bg-slate-100 disabled:opacity-50', m.danger && 'text-red-700')}>{I && <I size={17} aria-hidden />}{m.label}</button>
          ) })}
        </div>
      )}
    </div>
  )
}
export const BackLink = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button type="button" onClick={onClick} className="-ml-1 mb-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-1 font-medium text-navy hover:underline"><ArrowLeft size={18} aria-hidden />{children}</button>
/** Một dòng chứng từ trong danh sách: mã, mô tả, trạng thái và việc kế tiếp. */
export function DocRow({ id, sub, meta, badge, next, onClick }: { id: ReactNode; sub: ReactNode; meta: ReactNode; badge: ReactNode; next?: ReactNode; onClick: () => void }) {
  return (
    <li><button type="button" onClick={onClick} className="group flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line px-4 py-3.5 text-left hover:bg-slate-50 sm:flex-nowrap sm:px-5">
      <span className="min-w-0 flex-1 basis-52"><b className="block text-base font-semibold">{id}</b><span className="block truncate text-mute">{sub}</span></span>
      <span className="w-full text-sub sm:w-44 sm:shrink-0">{meta}</span>
      <span className="sm:w-36 sm:shrink-0">{badge}</span>
      <span className="ml-auto inline-flex items-center justify-end gap-1 font-medium text-navy sm:w-40 sm:shrink-0">{next}<ChevronRight size={18} className="text-slate-400 group-hover:text-navy" aria-hidden /></span>
    </button></li>
  )
}

export function Badge({ tone = 'slate', children, dot = true, icon: Icon }: { tone?: Tone; children: ReactNode; dot?: boolean; icon?: LucideIcon }) {
  const t = TONE[tone]
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2 py-px text-xs font-medium whitespace-nowrap', t.bg, t.text, t.border)}>
      {Icon ? <Icon size={12} aria-hidden /> : dot && <span className="size-1.5 rounded-full" style={{ background: t.dot }} />}
      {children}
    </span>
  )
}

export function Field({ label, hint, error, children, className, group }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string; /** nhóm nút thay vì một ô nhập */ group?: boolean }) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className={cx('block min-w-0', className)}>
      <span className="mb-1 block text-xs font-medium text-sub">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-mute">{hint}</span> : null}
    </Tag>
  )
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx('fld', p.className)} />
export const Select = ({ options, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string; disabled?: boolean }[] }) => (
  <select {...p} className={cx('fld', p.className)}>
    {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
  </select>
)
/** Ô nhập số cho phép dấu phẩy thập phân kiểu Việt Nam. */
export function NumInput({ value, onChange, digits = 0, ...rest }: { value: number; onChange: (n: number) => void; digits?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (n: number) => (Number.isFinite(n) ? n.toLocaleString('vi-VN', { maximumFractionDigits: digits }) : '')
  const [text, setText] = useState(show(value))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current && !(Number.isNaN(value) && Number.isNaN(last.current))) { last.current = value; setText(show(value)) } })
  return (
    <Input inputMode={digits ? 'decimal' : 'numeric'} value={text} {...rest} onBlur={(e) => { setText(show(value)); rest.onBlur?.(e) }} onChange={(e) => {
      const t = e.target.value.replace(/[^\d.,-]/g, '')
      setText(t)
      const n = t.trim() === '' ? NaN : digits ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/[.,]/g, ''))
      last.current = n
      onChange(n)
    }} />
  )
}
/** Ô ngày kiểu dd/MM/yyyy (hoặc dd/MM/yyyy HH:mm), không phụ thuộc ngôn ngữ trình duyệt. Giá trị vào ra là chuỗi ISO. */
export function DateInput({ value, onChange, time, ...rest }: { value: string; onChange: (iso: string) => void; time?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (v: string) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}${time ? ` ${v.slice(11, 16)}` : ''}` : '')
  const parse = (t: string) => {
    const m = t.trim().match(time ? /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})$/ : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (!m) return null
    const [d, mo, y, h = 0, mi = 0] = m.slice(1).map(Number)
    const x = new Date(y, mo - 1, d, h, mi)
    if (x.getDate() !== d || x.getMonth() !== mo - 1 || h > 23 || mi > 59) return null
    const p = (n: number) => String(n).padStart(2, '0')
    return `${y}-${p(mo)}-${p(d)}${time ? `T${p(h)}:${p(mi)}` : ''}`
  }
  const [text, setText] = useState(show(value))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current) { last.current = value; setText(show(value)) } })
  const send = (iso: string) => { last.current = iso; onChange(iso) }
  const bad = text.trim() !== '' && parse(text) === null
  return (
    <span className="relative block">
      <Input inputMode="numeric" placeholder={time ? 'dd/MM/yyyy HH:mm' : 'dd/MM/yyyy'} {...rest} value={text} aria-invalid={bad} className={cx('!pr-8', bad && '!border-red-400', rest.className)}
        onChange={(e) => { const t = e.target.value.replace(/[^\d/: ]/g, ''); setText(t); if (!t.trim()) send(''); else { const iso = parse(t); if (iso) send(iso) } }} onBlur={() => setText(show(value))} />
      <CalendarDays size={15} aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-mute" />
      {!rest.disabled && <input type={time ? 'datetime-local' : 'date'} tabIndex={-1} aria-hidden value={value} onChange={(e) => { send(e.target.value); setText(show(e.target.value)) }} className="date-pick absolute inset-y-0 right-0 w-8 cursor-pointer opacity-0" />}
    </span>
  )
}
export function Check2({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('inline-flex items-center gap-2 select-none', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-navy" />
      <span>{children}</span>
    </label>
  )
}
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="inline-flex items-center gap-2 text-sm font-medium disabled:opacity-50">
      <span className={cx('flex h-5 w-9 items-center rounded-full p-0.5 transition-colors', on ? 'bg-act' : 'bg-slate-300')}>
        <span className={cx('size-4 rounded-full bg-white shadow transition-transform', on && 'translate-x-4')} />
      </span>
      {label}
    </button>
  )
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-md border border-line-2 bg-slate-100 p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx('h-7 rounded px-2.5 text-xs font-medium whitespace-nowrap transition-colors', value === o.value ? 'bg-white text-navy shadow-sm' : 'text-sub hover:text-ink')}>{o.label}</button>
      ))}
    </div>
  )
}
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number; icon?: LucideIcon }[] }) {
  return (
    <div role="tablist" className="thin-scroll flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.value} role="tab" type="button" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cx('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap', value === t.value ? 'border-act text-ink' : 'border-transparent text-mute hover:text-ink')}>
          {t.icon && <t.icon size={15} aria-hidden className="@max-[1060px]:hidden" />}{t.label}
          {t.count !== undefined && <span className="rounded-full bg-slate-200 px-1.5 text-2xs text-sub">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="@container"><ol className="flex">
      {steps.map((s, i) => {
        const done = i < current
        const on = i === current
        return (
          <li key={s} aria-current={on ? 'step' : undefined} className={cx('relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center @[720px]:flex-row @[720px]:gap-0', i < steps.length - 1 ? '@[720px]:flex-auto' : '@[720px]:flex-none')}>
            <span className={cx('grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold', done ? 'bg-green-600 text-white' : on ? 'bg-act text-white' : 'bg-slate-200 text-mute')}>{done ? <Check size={14} /> : i + 1}</span>
            <span className={cx('px-1 text-xs leading-tight @[720px]:pr-0 @[720px]:pl-1.5 @[720px]:whitespace-nowrap', on ? 'font-semibold text-ink' : done ? 'text-sub' : 'text-mute')}>{s}</span>
            {i < steps.length - 1 && <span className={cx('absolute top-3 right-[calc(-50%+16px)] left-[calc(50%+16px)] h-px @[720px]:static @[720px]:mx-2.5 @[720px]:min-w-4 @[720px]:flex-1', done ? 'bg-green-600' : 'bg-line-2')} />}
          </li>
        )
      })}
    </ol></div>
  )
}

export function Modal({ title, sub, onClose, children, footer, width = 640 }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = ref.current!
    ;(root.querySelector<HTMLElement>('[data-autofocus]') ?? root).focus()
    const key = (e: KeyboardEvent) => {
      // chỉ hộp thoại trên cùng phản ứng với phím
      const all = document.querySelectorAll('[data-modal]')
      if (all[all.length - 1] !== root) return
      if (e.key === 'Escape') { e.stopPropagation(); close.current() }
      if (e.key === 'Tab') {
        const f = [...root.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex="0"]')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent)
        if (!f.length) return
        const first = f[0]; const last = f[f.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); prev?.focus?.() }
  }, [])
  return (
    createPortal(<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 print:hidden p-4 sm:py-10" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} data-modal tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="anim-pop flex w-full flex-col rounded-xl bg-white shadow-pop outline-none" style={{ maxWidth: width }}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
          <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2>{sub && <p className="text-sm text-mute">{sub}</p>}</div>
          <Button variant="ghost" icon={X} onClick={onClose} aria-label="Đóng" />
        </header>
        <div className="min-w-0 px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>, document.body)
  )
}

export function Empty({ title, children, icon: Icon = Inbox }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
      <Icon size={26} className="mb-1 text-slate-400" aria-hidden />
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-mute">{children}</div>}
    </div>
  )
}
export function Note({ tone = 'slate', children, icon }: { tone?: Tone; children: ReactNode; icon?: LucideIcon }) {
  const t = TONE[tone]
  const I = icon ?? (tone === 'red' || tone === 'amber' ? TriangleAlert : tone === 'green' ? CircleCheck : CircleAlert)
  return <div className={cx('flex gap-2 rounded-md border px-3 py-2', t.bg, t.text, t.border)}><I size={16} className="mt-px shrink-0" aria-hidden /><div className="min-w-0">{children}</div></div>
}
export function Bar({ value, color = '#1E3A8A', label }: { value: number; color?: string; label?: string }) {
  return <div role="img" aria-label={label ?? `${fNum(value, 0)}%`} className="h-2 w-full overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} /></div>
}
export function Facts({ items, cols = 2 }: { items: [string, ReactNode][]; cols?: 1 | 2 | 3 | 4 }) {
  return (
    <div className="@container"><dl className={cx('grid gap-x-5 gap-y-2.5', cols === 1 ? '' : cols === 2 ? 'grid-cols-2' : cols === 3 ? 'grid-cols-2 @[520px]:grid-cols-3' : 'grid-cols-2 @[620px]:grid-cols-4')}>
      {items.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-mute">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}
    </dl></div>
  )
}

export interface Col<T> { key: string; head: ReactNode; cell: (r: T) => ReactNode; sort?: (r: T) => string | number; num?: boolean; className?: string }
export function Table<T>({ cols, rows, rowKey, onRow, page = 0, empty = 'Không có dữ liệu phù hợp', initial, selected, label }: {
  cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRow?: (r: T) => void; page?: number; empty?: string; initial?: { key: string; desc?: boolean }; selected?: string | null; label?: string
}) {
  const [sort, setSort] = useState(initial ?? null)
  const [at, setAt] = useState(0)
  const sorted = useMemo(() => {
    const c = sort && cols.find((x) => x.key === sort.key)
    if (!c?.sort) return rows
    const f = c.sort
    return [...rows].sort((a, b) => { const x = f(a); const y = f(b); const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi'); return sort!.desc ? -r : r })
  }, [rows, sort, cols])
  const pages = page ? Math.max(1, Math.ceil(sorted.length / page)) : 1
  const cur = Math.min(at, pages - 1)
  const view = page ? sorted.slice(cur * page, cur * page + page) : sorted
  return (
    <div>
      <div className="thin-scroll overflow-x-auto">
        <table className="w-full border-collapse text-left" aria-label={label}>
          <thead>
            <tr className="border-b border-line bg-slate-50 text-xs text-sub">
              {cols.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined} className={cx('px-3 py-2 whitespace-nowrap @max-[1060px]:px-2.5', c.num && 'text-right')}>
                  {c.sort ? (
                    <button type="button" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key }))} className="inline-flex items-center gap-1 font-semibold hover:text-ink">
                      {c.head}{sort?.key === c.key && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                    </button>
                  ) : c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => {
              const k = rowKey(r)
              return (
                <tr key={k} onClick={onRow && (() => onRow(r))} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow && ((e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRow(r) })}
                  className={cx('border-b border-line last:border-0', onRow && 'cursor-pointer hover:bg-slate-50', selected === k && 'bg-navy-soft hover:bg-navy-soft')}>
                  {cols.map((c) => {
                    const v = c.cell(r)
                    // Mã ô, mã chứng từ, ngày tháng không được gãy dòng ở dấu gạch nối
                    const code = typeof v === 'string' && !v.includes(' ')
                    return <td key={c.key} className={cx('px-3 py-2 @max-[1060px]:px-2.5', (c.num || code) && 'whitespace-nowrap', c.num && 'text-right', c.className)}>{v}</td>
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <Empty title={empty} />}
      </div>
      {page > 0 && rows.length > page && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-xs text-mute">
          <span>{fNum(cur * page + 1)}–{fNum(Math.min(rows.length, (cur + 1) * page))} trong {fNum(rows.length)} dòng</span>
          <span className="flex items-center gap-1">
            <Button size="sm" icon={ChevronLeft} aria-label="Trang trước" disabled={cur === 0} onClick={() => setAt(cur - 1)} />
            <span className="px-1">Trang {cur + 1}/{pages}</span>
            <Button size="sm" icon={ChevronRight} aria-label="Trang sau" disabled={cur >= pages - 1} onClick={() => setAt(cur + 1)} />
          </span>
        </div>
      )}
    </div>
  )
}

export function Code({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return onClick
    ? <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} className="font-semibold whitespace-nowrap text-navy underline-offset-2 hover:underline">{children}</button>
    : <span className="font-semibold whitespace-nowrap">{children}</span>
}
export const match = (q: string, ...v: (string | null | undefined)[]) => { const n = norm(q.trim()); return !n || v.some((x) => x && norm(x).includes(n)) }

export function Toaster() {
  const { toasts, dropToast, scannerDock, page } = useUi()
  const I = { ok: CircleCheck, err: CircleAlert, warn: TriangleAlert }
  const C = { ok: 'text-green-600', err: 'text-red-600', warn: 'text-amber-600' }
  return (
    <div aria-live="polite" className={cx('fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 max-md:bottom-24', scannerDock && page !== 'scanner' && 'lg:right-[408px]')}>
      {toasts.map((t) => { const Icon = I[t.tone]; return (
        <div key={t.id} role={t.tone === 'err' ? 'alert' : 'status'} className="anim-slide flex items-start gap-2.5 rounded-lg border border-line bg-white p-3 shadow-pop">
          <Icon size={18} className={cx('shrink-0', C[t.tone])} aria-hidden /><p className="min-w-0 flex-1">{t.msg}</p>
          <button type="button" aria-label="Đóng thông báo" onClick={() => dropToast(t.id)} className="text-mute hover:text-ink"><X size={15} /></button>
        </div>
      ) })}
    </div>
  )
}

export function AskDialog() {
  const ask = useUi((u) => u.ask)
  return ask ? <AskInner key={ask.title + ask.body} ask={ask} /> : null
}
function AskInner({ ask }: { ask: NonNullable<ReturnType<typeof useUi.getState>['ask']> }) {
  const [v, setV] = useState('')
  const done = (r: string | null) => { useUi.setState({ ask: null }); ask.resolve(r) }
  const ok = !ask.reason || v.trim().length > 0
  return (
    <Modal title={ask.title} width={480} onClose={() => done(null)} footer={<>
      <Button onClick={() => done(null)}>Quay lại</Button>
      <Button variant={ask.danger ? 'danger' : 'primary'} disabled={!ok} onClick={() => done(v.trim())} data-autofocus={ask.reason ? undefined : true}>{ask.confirm}</Button>
    </>}>
      {ask.body && <p className="mb-3 text-sub">{ask.body}</p>}
      {ask.reason && <>
        <Field label={`${ask.reason.label} (bắt buộc)`}><textarea data-autofocus rows={2} className="fld" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ok) done(v.trim()) }} /></Field>
        <div className="mt-2 flex flex-wrap gap-1.5">{ask.reason.suggestions.map((x) => <button key={x} type="button" onClick={() => setV(x)} className="rounded-full border border-line-2 px-2.5 py-0.5 text-xs text-sub hover:border-navy hover:text-navy">{x}</button>)}</div>
      </>}
    </Modal>
  )
}
