import { PLATFORM, createFeed } from './feed.js'
import { openStream } from './stream.js'

const $ = (id) => document.getElementById(id)
const box = $('scroll')
const root = $('feed')
const STATE = {
  connecting: 'menghubungkan', connected: 'LIVE', reconnecting: 'menyambung ulang',
  offline: 'tidak live', ended: 'live berakhir', error: 'gagal'
}
const nf = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })

let size = Number(localStorage.getItem('size')) || 16
const config = () => ({
  bubble: 'dark', accent: '#4f9cff', opacity: 100, radius: 14, maxWidth: 100, clamp: 0, anim: 'none', animMs: 0,
  size, gap: 8, lines: 300, fade: 0, align: 'top', side: 'left', layout: 'stacked', avatar: true, badges: true,
  tag: 'auto', tagStyle: 'logo', gift: true, follow: true, share: true, pin: true
})
const feed = createFeed(root, config(), false)
const state = { status: [], stats: {} }
let stick = true
let lastTop = 0
let unread = 0

function toBottom() {
  stick = true
  unread = 0
  $('jump').hidden = true
  box.scrollTop = box.scrollHeight
}

box.addEventListener('scroll', () => {
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40
  if (atBottom) {
    if (!stick) toBottom()
  } else if (box.scrollTop < lastTop - 2) stick = false
  lastTop = box.scrollTop
}, { passive: true })
$('jump').addEventListener('click', toBottom)
new ResizeObserver(() => stick && toBottom()).observe(root)
new ResizeObserver(() => stick && toBottom()).observe(box)

function add(rows, animate) {
  const n = feed.add(rows, animate)
  $('empty').hidden = !!root.querySelector('.o-row')
  if (stick) toBottom()
  else if (n) {
    unread += n
    $('jump').textContent = `${unread} pesan baru`
    $('jump').hidden = false
  }
}

function setPin(row) {
  feed.setPin(row, false)
  $('empty').hidden = !!root.querySelector('.o-row')
  if (stick) toBottom()
}

function drawSources() {
  const wrap = $('sources')
  wrap.replaceChildren()
  for (const st of state.status) {
    if (st.state === 'idle') continue
    const line = document.createElement('div')
    line.className = 'source'
    const who = document.createElement('span')
    who.className = 'who'
    who.textContent = PLATFORM[st.platform].name + (st.no ? ' ' + st.no : '') + (st.username ? ' · ' + st.username : '') + ' '
    const s = document.createElement('span')
    s.className = 'state' + (st.state === 'connected' ? ' live' : '')
    s.textContent = STATE[st.state] || ''
    who.appendChild(s)
    line.appendChild(who)
    const v = state.stats[st.source]
    if (v) {
      const nums = document.createElement('span')
      nums.className = 'nums'
      for (const [value, label] of [[v.viewers, 'penonton'], ...(st.platform === 'kick' ? [] : [[v.likes, 'suka']])]) {
        const n = document.createElement('span')
        const small = document.createElement('small')
        small.textContent = label
        n.append(nf.format(value), small)
        nums.appendChild(n)
      }
      line.appendChild(nums)
    }
    wrap.appendChild(line)
  }
  if (!wrap.children.length) {
    const p = document.createElement('p')
    p.className = 'idle'
    p.textContent = 'Belum ada live yang tersambung di komputer.'
    wrap.appendChild(p)
  }
}

document.querySelector('.seg').addEventListener('click', (e) => {
  const f = e.target.dataset?.filter
  if (!f) return
  box.dataset.filter = f
  for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b === e.target)
  toBottom()
})
document.querySelector('.zoom').addEventListener('click', (e) => {
  const d = Number(e.target.dataset?.size)
  if (!d) return
  size = Math.min(28, Math.max(13, size + d))
  localStorage.setItem('size', String(size))
  feed.setConfig(config())
  if (stick) toBottom()
})

openStream({
  init(d) {
    $('down').hidden = true
    state.status = d.status
    state.stats = d.stats
    drawSources()
    setPin(d.pin)
    add(d.rows, false)
  },
  rows: (rows) => add(rows),
  pin: setPin,
  stats(d) {
    state.stats[d.source] = d.stats
    drawSources()
  },
  status(d) {
    state.status = d
    drawSources()
  },
  clear(d) {
    feed.clear(d.source)
    delete state.stats[d.source]
    $('empty').hidden = !!root.querySelector('.o-row')
  },
  down: () => ($('down').hidden = false)
})
