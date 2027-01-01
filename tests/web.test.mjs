import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import { after, test } from 'node:test'
import { load } from './load.mjs'

const m = await load('main/webServer.ts', 'main/liveFeed.ts', 'main/bus.ts', 'main/updater.ts', 'main/youtube.ts', 'shared/obs.ts', 'shared/sources.ts')
const feed = new m.LiveFeed()
let token = 'rahasia'
const make = (scope, port) => new m.WebServer(feed, { scope, port, path: '/p', page: 'overlay', version: '1', token: () => token, extra: () => ({ config: m.OBS_DEFAULTS }) })
const srv = make('local', 39510)
await srv.apply(true)
after(() => srv.dispose())
const base = new URL(srv.status().urls[0]).origin

const get = (path, headers = {}) =>
  new Promise((ok, no) => {
    const r = request(base + path, { headers }, (res) => {
      let body = ''
      res.on('data', (d) => (body += d))
      res.on('end', () => ok({ code: res.statusCode, body, headers: res.headers }))
    })
    r.on('error', no)
    r.end()
  })

/** Buka /events dan kumpulkan event yang masuk */
const listen = () =>
  new Promise((ok) => {
    const events = []
    const r = request(`${base}/events?token=${token}`, (res) => {
      res.setEncoding('utf8')
      let buf = ''
      res.on('data', (d) => {
        buf += d
        for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
          const [, name, data] = buf.slice(0, i).match(/event: (\w+)\ndata: (.*)/) ?? []
          if (name) events.push([name, JSON.parse(data)])
          if (events.length === 1) ok({ events, close: () => r.destroy() })
        }
      })
    })
    r.on('error', () => {})
    r.end()
  })
const wait = () => new Promise((r) => setTimeout(r, 60))

const chat = (id, text) => ({ id, platform: 'tiktok', user: 'u', nick: 'N', text, avatar: 'http://tidak-aman/a.png' })
const batch = (over) => ({ source: 'tt', platform: 'tiktok', chats: [], gifts: [], events: [], ...over })

test('halaman butuh kode yang benar, dan Host asing ditolak', async () => {
  assert.equal((await get('/p')).code, 403)
  assert.equal((await get('/p?token=salah')).code, 403)
  assert.equal((await get('/p?token=rahasia')).code, 200)
  assert.equal((await get('/p?token=rahasia', { host: 'jahat.example:39510' })).code, 403)
  assert.equal((await get('/assets/feed.js')).headers['content-type'], 'text/javascript; charset=utf-8')
  assert.equal((await get('/assets/constructor')).code, 404)
})

test('komentar, statistik, dan pengaturan sampai ke halaman yang terbuka', async () => {
  const s = await listen()
  assert.equal(s.events[0][1].config.bubble, 'dark')
  m.publishBatch(batch({ chats: [chat(1, 'halo')], events: [{ id: 2, kind: 'join', user: 'x', nick: 'X' }], stats: { viewers: 5, totalViewers: 6, likes: 7 } }))
  feed.emit('config', { ...m.OBS_DEFAULTS, bubble: 'neon' })
  await wait()
  const rows = s.events.find((e) => e[0] === 'rows')[1]
  assert.equal(rows.length, 1)
  assert.equal(rows[0].avatar, undefined)
  assert.deepEqual(s.events.map((e) => e[0]), ['init', 'stats', 'rows', 'config'])
  s.close()
  await wait()
  assert.equal(srv.status().clients, 0)
})

test('halaman yang baru dibuka mendapat komentar terakhir; live baru mengosongkannya', async () => {
  const a = await listen()
  assert.ok(a.events[0][1].rows.some((r) => r.text === 'halo'))
  m.publishStatus({ source: 'tt', platform: 'tiktok', state: 'connecting' })
  await wait()
  assert.ok(a.events.some((e) => e[0] === 'clear'))
  assert.equal(feed.rows.length, 0)
  a.close()
})

test('sematan sampai ke halaman yang terbuka dan yang baru dibuka, lalu lepas saat live-nya diganti', async () => {
  const a = await listen()
  assert.equal(a.events[0][1].pin, null)
  feed.setPin({ ...chat(9, 'disematkan'), source: 'tt', no: 2 })
  const b = await listen()
  const { pin } = b.events[0][1]
  assert.deepEqual([pin.text, pin.no, pin.avatar], ['disematkan', 2, undefined])
  m.publishStatus({ source: 'lain', platform: 'youtube', state: 'connecting' })
  assert.ok(feed.pin)
  m.publishStatus({ source: 'tt', platform: 'tiktok', state: 'connected' })
  m.publishStatus({ source: 'tt', platform: 'tiktok', state: 'connecting' })
  await wait()
  assert.deepEqual(a.events.filter((e) => e[0] === 'pin').map((e) => e[1]?.text), ['disematkan', undefined])
  a.close()
  b.close()
})

test('dock: hanya dock dengan kode yang benar yang boleh menyematkan', async () => {
  const f = new m.LiveFeed()
  const d = new m.WebServer(f, { scope: 'local', port: 39530, path: '/dock', page: 'dock', version: '1', token: () => token, pin: (id) => f.pinRow(id) })
  await d.apply(true)
  m.publishBatch(batch({ chats: [chat(7, 'dari dock')], gifts: [{ id: 8, user: 'b', nick: 'B', gift: 'Rose', count: 1, diamonds: 1 }] }))
  const at = new URL(d.status().urls[0]).origin
  const post = async (q, o = at, path = '/pin') => (await fetch(`${o}${path}?${q}`, { method: 'POST' })).status
  const [row, gift] = f.rows
  assert.equal(await post(`token=salah&id=${row.id}`), 403)
  assert.equal(await post(`token=${token}&id=${row.id}`, base), 405)
  assert.equal(await post(`token=${token}`, at, '/dock'), 404)
  assert.equal(await post(`token=${token}&id=${gift.id}`), 404)
  assert.equal(f.pin, null)
  assert.equal(await post(`token=${token}&id=${row.id}`), 200)
  assert.deepEqual([f.pin.text, f.pin.cid], ['dari dock', 7])
  assert.equal(await post(`token=${token}&id=hilang`), 404)
  assert.ok(f.pin)
  assert.equal(await post(`token=${token}`), 200)
  assert.equal(f.pin, null)
  assert.match(await (await fetch(`${at}/dock?token=${token}`)).text(), /<body class="dock">/)
  d.dispose()
})

test('nomor baris berbeda setelah aplikasi dibuka ulang', async () => {
  await wait()
  assert.notEqual(new m.LiveFeed().nextId(), feed.nextId())
  assert.notEqual(new m.LiveFeed().nextId().split('-')[0], feed.nextId().split('-')[0])
})

test('port terpakai: pindah ke port berikutnya; nyala-mati beruntun berakhir sesuai permintaan terakhir', async () => {
  const two = make('local', 39510)
  void two.apply(true)
  void two.apply(false)
  await two.apply(true)
  assert.equal(new URL(two.status().urls[0]).port, '39511')
  await two.apply(false)
  assert.equal(two.status().enabled, false)
})

test('alamat jaringan lokal', () => {
  for (const ip of ['192.168.1.4', '10.0.0.2', '172.20.1.1', '::ffff:192.168.0.9', '127.0.0.1']) assert.ok(m.isPrivateIp(ip), ip)
  for (const ip of ['8.8.8.8', '172.32.0.1', 'example.com', '192.168.1', '::ffff:1.1.1.1']) assert.ok(!m.isPrivateIp(ip), ip)
  const n = (address) => [{ family: 'IPv4', internal: false, address }]
  assert.deepEqual(m.lanAddresses({ 'vEthernet (WSL)': n('172.20.0.1'), 'Wi-Fi': n('192.168.1.4'), Publik: n('8.8.8.8') }), ['192.168.1.4', '172.20.0.1'])
})

test('kode HP: 10 karakter yang diterima oleh pengaturan', () => {
  for (let i = 0; i < 200; i++) assert.match(m.newShortToken(), /^[a-z0-9]{10}$/)
})

test('pengaturan overlay dari luar dibersihkan', () => {
  const c = m.cleanObs({ bubble: 'x', maxWidth: 999, accent: 'red;}', anim: 'none', gift: 'ya', asing: 1 })
  assert.equal(c.bubble, 'dark')
  assert.equal(c.maxWidth, 100)
  assert.equal(c.accent, m.OBS_DEFAULTS.accent)
  assert.equal(c.anim, 'none')
  assert.equal(c.gift, true)
  assert.ok(!('asing' in c))
})

test('pembaruan: urutan versi dan pemeriksaan rilis', () => {
  assert.ok(m.compareVersions('1.10.0', '1.9.9') > 0)
  assert.ok(m.compareVersions('v1.0.3', '1.0.3') === 0)
  assert.throws(() => m.compareVersions('1.1.0-beta', '1.0.0'))
  const rel = (over) => ({ tag_name: 'v1.1.0', assets: [{ name: 'live-comment-overlay-setup-1.1.0.exe', size: 100, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/MasAjie12/live-comment-overlay/releases/download/v1.1.0/x.exe', ...over }] })
  assert.equal(m.pickInstaller(rel()).version, '1.1.0')
  assert.throws(() => m.pickInstaller(rel({ digest: null })))
  assert.throws(() => m.pickInstaller(rel({ browser_download_url: 'https://evil.example/x.exe' })))
  assert.throws(() => m.pickInstaller(rel({ name: 'lain.exe' })))
})

test('demo di situs memakai mesin bubble yang sama dengan aplikasi (kalau gagal: npm run docs:sync)', () => {
  for (const f of ['feed.js', 'feed.css', 'badges.css']) assert.equal(readFileSync(`docs/overlay/${f}`, 'utf8'), readFileSync(`src/web/${f}`, 'utf8'), f)
})

test('gift, follow, dan share sampai ke overlay dengan foto dan gambar, hanya dari https', () => {
  const rows = m.toRows(batch({
    events: [{ id: 1, kind: 'follow', user: 'a', nick: 'A', avatar: 'https://cdn/a.webp' }],
    gifts: [{ id: 2, user: 'b', nick: 'B', gift: 'Rose', count: 5, diamonds: 5, avatar: 'https://cdn/b.webp', image: 'http://cdn/rose.png' }]
  }), () => 'x', 0)
  assert.deepEqual(rows.map((r) => [r.kind, r.text, r.count, r.avatar, r.image]), [['follow', '', undefined, 'https://cdn/a.webp', undefined], ['gift', 'mengirim Rose', 5, 'https://cdn/b.webp', undefined]])
})

test('YouTube: gift, gift membership, dan sticker membawa gambar serta foto pengirim', () => {
  const y = new m.YouTubeService('yt')
  const pic = (url) => ({ sources: [{ url: url + '-kecil', width: 24 }, { url, width: 96 }] })
  const thumb = (url) => [{ url, width: 64 }]
  const author = { id: 'UC1', name: '@rani', thumbnails: thumb('https://yt/rani') }
  y.addItem({ type: 'LiveChatTextMessage', author, message: { runs: [{ text: 'halo' }] } })
  y.addItem({ type: 'GiftMessageView', author_name: { content: '@rani ' }, text: { content: 'sent 100' }, gift_image: pic('https://yt/gift') })
  y.addItem({ type: 'LiveChatSponsorshipsGiftPurchaseAnnouncement', author_external_channel_id: 'UC2', header: { author_name: { text: '@bagas' }, author_photo: thumb('https://yt/bagas'), primary_text: { runs: [{ text: 'Gifted 5 memberships' }] }, image: thumb('https://yt/member') } })
  y.addItem({ type: 'LiveChatPaidSticker', author, purchase_amount: 'Rp10.000', sticker: thumb('//yt/sticker') })
  assert.deepEqual(y.chats.slice(1).map((c) => [c.nick, c.avatar, c.paid.kind, c.paid.amount, c.paid.image]), [
    ['@rani', 'https://yt/rani', 'gift', '100', 'https://yt/gift'],
    ['@bagas', 'https://yt/bagas', 'gift', undefined, 'https://yt/member'],
    ['@rani', 'https://yt/rani', 'sticker', 'Rp10.000', 'https://yt/sticker']
  ])
})

test('dua live YouTube: diberi nomor, chat yang sama tidak tampil ganda, dan dikosongkan sendiri-sendiri', () => {
  const list = [{ id: 'a', platform: 'youtube', input: '' }, { id: 't', platform: 'tiktok', input: '' }, { id: 'b', platform: 'youtube', input: '' }]
  const f = new m.LiveFeed(() => list)
  const status = (source, state) => m.publishStatus({ source, platform: list.find((s) => s.id === source).platform, state })
  status('t', 'connected'); status('b', 'connected')
  assert.equal(f.no('b'), undefined)
  status('a', 'connected')
  assert.deepEqual(f.statusList().map((s) => [s.source, s.no]), [['a', 1], ['t', undefined], ['b', 2]])
  m.publishBatch({ source: 'a', platform: 'youtube', chats: [{ ...chat(1, 'satu'), platform: 'youtube' }], gifts: [], events: [] })
  m.publishBatch({ source: 'b', platform: 'youtube', chats: [{ ...chat(1, 'dua'), platform: 'youtube' }], gifts: [], events: [] })
  assert.deepEqual(f.rows.map((r) => [r.text, r.no]), [['satu', 1], ['dua', 2]])
  status('a', 'connecting')
  assert.deepEqual(f.rows.map((r) => r.text), ['dua'])
  const [x, y] = [new m.YouTubeService('a'), new m.YouTubeService('b')]
  const item = (id) => ({ type: 'LiveChatTextMessage', id, author: { id: 'U', name: '@u' }, message: { runs: [{ text: id }] } })
  x.addItem(item('m1')); y.addItem(item('m1')); y.addItem(item('m2'))
  assert.deepEqual([x.chats.length, y.chats.map((c) => c.text)], [1, ['m2']])
})

test('daftar live dari berkas pengaturan dibersihkan', () => {
  const def = [{ id: 'tiktok', platform: 'tiktok', input: 'lama' }]
  assert.equal(m.cleanSources(undefined, def), def)
  assert.equal(m.cleanSources([{ id: 'x', platform: 'lain' }], def), def)
  const many = Array.from({ length: 9 }, (_, i) => ({ id: 'y' + (i % 8), platform: 'youtube', input: 5 }))
  assert.deepEqual(m.cleanSources(many, def).map((s) => s.input), Array(6).fill('5'))
})
