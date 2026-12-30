import { createFeed } from './feed.js'
import { openStream } from './stream.js'

/**
 * Tampilan diatur dari Pengaturan aplikasi. Parameter URL dari versi lama tetap dihormati bila ada, supaya scene
 * OBS yang sudah dibuat tidak berubah: size, lines, fade, tag, tagstyle, bg, align, badges.
 */
function overrides() {
  const q = new URLSearchParams(location.search)
  const o = {}
  const num = (name, min, max) => {
    const v = parseFloat(q.get(name))
    if (Number.isFinite(v)) o[name] = Math.min(max, Math.max(min, v))
  }
  num('size', 8, 120)
  num('lines', 1, 50)
  num('fade', 0, 3600)
  if (o.lines) o.lines = Math.round(o.lines)
  if (['auto', 'on', 'off'].includes(q.get('tag'))) o.tag = q.get('tag')
  if (['text', 'logo'].includes(q.get('tagstyle'))) o.tagStyle = q.get('tagstyle')
  if (['top', 'bottom'].includes(q.get('align'))) o.align = q.get('align')
  if (q.has('bg')) o.bubble = q.get('bg') === '1' ? 'dark' : 'none'
  if (q.has('badges')) o.badges = q.get('badges') !== '0'
  return o
}

const fixed = overrides()
const root = document.getElementById('feed')
let feed = null

function apply(cfg) {
  const next = { ...cfg, ...fixed }
  if (feed) feed.setConfig(next)
  else feed = createFeed(root, next)
}

openStream({
  init(d) {
    apply(d.config)
    feed.setPin(d.pin, false)
    feed.add(d.rows, false)
  },
  config: apply,
  rows: (rows) => feed?.add(rows),
  pin: (row) => feed?.setPin(row),
  clear: (d) => feed?.clear(d.source)
})
