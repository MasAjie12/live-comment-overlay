import type { GiftItem } from '../../../shared/types'
import { fmt } from '../utils'

/** Gift terbaru dalam satu baris yang bisa digeser */
export function GiftStrip({ gifts }: { gifts: GiftItem[] }) {
  if (!gifts.length) return null
  return (
    <section class="gifts" aria-label="Gift terbaru" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
      {gifts.map((g) => (
        <span class="gift item" key={g.id} title={g.diamonds > 0 ? `${fmt(g.diamonds)} koin` : undefined}>
          <span class="gift-who">{g.nick}</span> {g.gift} <b>×{g.count}</b>
        </span>
      ))}
    </section>
  )
}
