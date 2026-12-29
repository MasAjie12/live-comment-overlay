import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { ServerInfo } from '../../../shared/types'

/** Kelompok pengaturan yang berhubungan, dengan judul kecil di atasnya */
export function Group({ title, note, children }: { title?: string; note?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="group">
      {title ? <h3>{title}</h3> : null}
      <div class="group-box">{children}</div>
      {note ? <p class="note">{note}</p> : null}
    </section>
  )
}

export function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange(v: boolean): void }) {
  return (
    <label class="set-row">
      <span class="set-label">
        {label}
        {desc ? <small>{desc}</small> : null}
      </span>
      <input class="switch" type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  /** teks nilai di sebelah kanan, mis. (v) => `${v} px` */
  show(v: number): string
  onChange(v: number): void
}
export function Slider({ label, value, min, max, step = 1, show, onChange }: SliderProps) {
  return (
    <label class="set-row col">
      <span class="set-label">
        {label}
        <output>{show(value)}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={`--p:${((value - min) / (max - min)) * 100}%`}
        onInput={(e) => onChange(Number(e.currentTarget.value))}
      />
    </label>
  )
}

export function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div class="set-row wrap">
      <span class="set-label">{label}</span>
      <div class="segment" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} type="button" class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Tombol salin yang memberi tahu bahwa teks sudah tersalin */
export function CopyButton({ text, label = 'Salin', primary }: { text: string; label?: string; primary?: boolean }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1500)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button type="button" class={primary ? 'btn-primary' : 'btn-soft'} onClick={() => void window.overlay.copyText(text).then(() => setDone(true))}>
      {done ? 'Tersalin' : label}
    </button>
  )
}

/** Baca ulang status berkala selama halamannya terbuka */
export function usePoll<T>(read: () => Promise<T>, everyMs: number, key?: unknown): [T | null, (v: T) => void] {
  const [value, set] = useState<T | null>(null)
  useEffect(() => {
    let live = true
    const tick = (): void => void read().then((v) => live && set(v))
    tick()
    const t = setInterval(tick, everyMs)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [key])
  return [value, set]
}

export function ServerStatus({ info, idle, active }: { info: ServerInfo | null; idle: string; active(n: number): string }) {
  if (!info) return null
  if (info.error) return <p class="server-state err">{info.error}</p>
  return <p class={`server-state ${info.clients ? 'ok' : ''}`}>{info.clients ? active(info.clients) : idle}</p>
}
