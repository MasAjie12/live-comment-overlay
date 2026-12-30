import { useState } from 'preact/hooks'
import type { GiftItem } from '../../../shared/types'
import { fmt } from '../utils'
import { Icon } from './Icon'

/** Gambar asli gift; ikon kado bila gambarnya tidak ada atau gagal dimuat */
export function GiftImage({ src }: { src?: string }) {
  const [bad, setBad] = useState(false)
  if (src && !bad) return <img class="nt-img" src={src} alt="" decoding="async" referrerpolicy="no-referrer" onError={() => setBad(true)} />
  return (
    <span class="nt-icon">
      <Icon name="gift" />
    </span>
  )
}

/** Gift terbaru dalam satu baris yang bisa digeser */
export function GiftStrip({ gifts }: { gifts: (GiftItem & { source: string })[] }) {
  if (!gifts.length) return null
  return (
    <section class="gifts" aria-label="Gift terbaru" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
      {gifts.map((g) => (
        <span class="gift item" key={`${g.source}-${g.id}`} title={`${g.gift}${g.diamonds > 0 ? `, ${fmt(g.diamonds)} koin` : ''}`}>
          <GiftImage src={g.image} />
          <span class="gift-who">{g.nick}</span> <b>×{g.count}</b>
        </span>
      ))}
    </section>
  )
}
