import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { beforeEach, mock, test } from 'node:test'
import { load } from './load.mjs'

const { TikTokService, onBatch, onStatus } = await load('main/tiktok.ts', 'main/bus.ts')
console.error = () => {}

let conns, plan, chats, gifts, events, states
onBatch((b) => {
  chats.push(...b.chats)
  gifts.push(...b.gifts)
  events.push(...b.events)
})
onStatus((s) => states.push(s.state))

/** Tiruan TikTokLiveConnection. `plan` menentukan hasil setiap connect(): 'ok' atau Error */
class Fake extends EventEmitter {
  constructor() {
    super()
    conns.push(this)
  }
  async connect(room) {
    this.room = room
    const r = plan.shift() ?? 'ok'
    if (r instanceof Error) throw r
    return { roomId: '77' }
  }
  async disconnect() {}
  frame() {
    this.emit('websocketData')
  }
  msg(type, data) {
    this.frame()
    this.emit('decodedData', type, { type, data })
  }
  chat(id, content, extra = {}) {
    this.msg('WebcastChatMessage', { common: { msgId: String(id) }, user: { id: '9', displayId: 'rani', nickname: 'Rani' }, content, emotes: [], ...extra })
  }
}

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const tick = async (ms) => { mock.timers.tick(ms); await settle() }
const last = () => conns[conns.length - 1]
const offline = () => new Error("The requested user isn't online :(")
const noRoom = () => new Error('Failed to retrieve Room ID from all sources.')

let svc
beforeEach(async () => {
  svc?.disconnect()
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 })
  conns = []; plan = []; chats = []; gifts = []; events = []; states = []
  svc = new TikTokService('tt', async () => Fake)
})
const texts = () => chats.map((c) => c.text)

test('komentar biasa masuk, dan kiriman ulang dengan msgId sama dibuang', async () => {
  await svc.connect('@rani')
  last().chat(1, 'halo')
  last().chat(1, 'halo')
  last().chat(2, 'halo')
  await tick(300)
  assert.deepEqual(texts(), ['halo', 'halo'])
  assert.equal(svc.getDiag().chat.duplicate, 1)
})

test('komentar emote dan pertanyaan ikut ditampilkan', async () => {
  await svc.connect('rani')
  const user = { displayId: 'a', nickname: 'A' }
  last().msg('WebcastEmoteChatMessage', { common: { msgId: '5' }, user, emoteList: [{ emoteId: 'x', image: { urlList: ['https://cdn/x.png'] } }] })
  last().msg('WebcastQuestionNewMessage', { common: { msgId: '6' }, data: { content: 'main apa kak?', user } })
  last().chat(7, '', { emotes: [{ index: 0, emote: { emoteId: 'y' } }] })
  await tick(300)
  assert.equal(chats[0].parts[0].url, 'https://cdn/x.png')
  assert.equal(chats[1].text, 'main apa kak?')
  assert.equal(chats[1].nick, 'A')
  assert.equal(chats[2].text, '[emote]')
})

test('emote disisipkan di posisi aslinya', async () => {
  await svc.connect('rani')
  last().chat(1, 'ab', { emotes: [{ index: 1, emote: { image: { urlList: ['https://cdn/e.png'] } } }] })
  await tick(300)
  assert.deepEqual(chats[0].parts.map((p) => p.t), ['text', 'emoji', 'text'])
})

test('lonjakan ratusan komentar sekaligus tidak ada yang hilang', async () => {
  await svc.connect('rani')
  for (let i = 1; i <= 400; i++) last().chat(i, `k${i}`)
  await tick(300)
  assert.equal(chats.length, 400)
})

test('koneksi putus: menyambung ulang dengan room yang sama, riwayat mengisi yang terlewat tanpa ganda', async () => {
  await svc.connect('rani')
  last().chat(1, 'satu')
  last().emit('disconnected', {})
  assert.equal(states.at(-1), 'reconnecting')
  await tick(2000)
  assert.equal(conns.length, 2)
  assert.equal(last().room, '77')
  last().chat(1, 'satu')
  last().chat(2, 'dua')
  await tick(300)
  assert.deepEqual(texts(), ['satu', 'dua'])
})

test('koneksi macet tanpa terputus terdeteksi dan disambung ulang', async () => {
  await svc.connect('rani')
  last().chat(1, 'x')
  for (let i = 0; i < 14; i++) await tick(5000)
  assert.ok(conns.length >= 2)
  assert.equal(states.at(-1), 'connected')
})

test('siaran terhenti sementara: menunggu host, bukan berhenti', async () => {
  await svc.connect('rani')
  plan = [offline(), offline(), 'ok']
  last().emit('streamEnd', { action: 4 })
  for (let i = 0; i < 3; i++) await tick(15_000)
  assert.equal(states.at(-1), 'connected')
  assert.ok(!states.includes('ended'))
  last().chat(9, 'lanjut')
  await tick(300)
  assert.deepEqual(texts(), ['lanjut'])
})

test('host tidak kembali: akhirnya dinyatakan berakhir', async () => {
  await svc.connect('rani')
  plan = Array.from({ length: 20 }, offline)
  last().emit('streamEnd', { action: 4 })
  for (let i = 0; i < 12; i++) await tick(15_000)
  assert.equal(states.at(-1), 'ended')
})

test('live berakhir: berhenti dan tidak menyambung ulang', async () => {
  await svc.connect('rani')
  last().emit('streamEnd', { action: 3 })
  await tick(120_000)
  assert.equal(states.at(-1), 'ended')
  assert.equal(conns.length, 1)
})

test('room ID gagal sesaat saat Hubungkan: dicoba lagi otomatis', async () => {
  plan = [noRoom(), noRoom(), 'ok']
  await svc.connect('rani')
  await tick(2500)
  await tick(2500)
  assert.equal(states.at(-1), 'connected')
})

test('akun tidak live saat Hubungkan: langsung diberi tahu', async () => {
  plan = [offline()]
  await svc.connect('rani')
  assert.equal(states.at(-1), 'offline')
  await tick(60_000)
  assert.equal(conns.length, 1)
})

test('putuskan saat menunggu sambung ulang: tidak tersambung lagi', async () => {
  await svc.connect('rani')
  last().emit('disconnected', {})
  svc.disconnect()
  await tick(300_000)
  assert.equal(conns.length, 1)
  assert.equal(states.at(-1), 'idle')
})

test('gift beruntun hanya tampil saat selesai', async () => {
  await svc.connect('rani')
  const g = (id, repeatCount, repeatEnd) => last().msg('WebcastGiftMessage', { common: { msgId: String(id) }, user: { displayId: 'b', nickname: 'B' }, giftId: '5', gift: { id: '5', name: 'Rose', type: 1, diamondCount: 1 }, repeatCount, repeatEnd })
  g(1, 1, 0); g(2, 5, 1)
  await tick(300)
  assert.deepEqual(gifts.map((x) => [x.gift, x.count, x.diamonds]), [['Rose', 5, 5]])
})

test('gift, follow, dan share membawa foto pengirim dan gambar gift', async () => {
  await svc.connect('rani')
  const user = { displayId: 'b', nickname: 'B', avatarThumb: { urlList: ['https://cdn/a.heic', 'https://cdn/a.webp'] } }
  const gift = { id: '5', name: 'Rose', type: 2, diamondCount: 1, image: { urlList: ['https://cdn/rose.png'] } }
  last().msg('WebcastGiftMessage', { common: { msgId: '1' }, user, giftId: '5', gift, repeatCount: 1 })
  last().msg('WebcastGiftMessage', { common: { msgId: '2' }, user, giftId: '5', repeatCount: 1 })
  last().msg('WebcastSocialMessage', { common: { msgId: '3' }, user, action: '1' })
  last().msg('WebcastSocialMessage', { common: { msgId: '4' }, user, action: '3' })
  await tick(300)
  assert.deepEqual(gifts.map((g) => [g.gift, g.image, g.avatar]), [['Rose', 'https://cdn/rose.png', 'https://cdn/a.webp'], ['Rose', 'https://cdn/rose.png', 'https://cdn/a.webp']])
  assert.deepEqual(events.map((e) => [e.kind, e.avatar]), [['follow', 'https://cdn/a.webp'], ['share', 'https://cdn/a.webp']])
})

test('dua live TikTok sekaligus: akun yang sama ditolak, akun lain jalan sendiri-sendiri', async () => {
  const two = new TikTokService('tt2', async () => Fake)
  await svc.connect('rani')
  await two.connect('@RANI')
  assert.equal(states.at(-1), 'error')
  assert.equal(conns.length, 1)
  await two.connect('bagas')
  assert.equal(conns.length, 2)
  svc.disconnect()
  last().chat(1, 'masih jalan')
  await tick(300)
  assert.deepEqual(texts(), ['masih jalan'])
  await svc.connect('rani')
  assert.equal(states.at(-1), 'connected')
  two.disconnect()
})
