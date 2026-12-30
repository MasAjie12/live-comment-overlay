import assert from 'node:assert/strict'
import { after, afterEach, test } from 'node:test'
import { WebSocketServer } from 'ws'
import { load } from './load.mjs'

const m = await load('main/twitch.ts', 'main/kick.ts', 'main/bus.ts')
console.error = () => {}

const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
await new Promise((r) => wss.once('listening', r))
const url = `ws://127.0.0.1:${wss.address().port}`
let onClient = () => {}
wss.on('connection', (c) => {
  c.got = []
  c.on('message', (d) => (c.got.push(String(d)), c.reply?.(String(d))))
  onClient(c)
})
after(() => (wss.close(), wss.clients.forEach((c) => c.terminate())))

let chats = []
let gifts = []
let stats
let states = []
m.onBatch((b) => { chats.push(...b.chats); gifts.push(...b.gifts); stats = b.stats ?? stats })
m.onStatus((s) => states.push(s))
const open = []
afterEach(() => {
  open.splice(0).forEach((s) => s.dispose())
  chats = []; gifts = []; states = []; stats = undefined
})
const until = async (ok) => {
  for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20))
  assert.ok(ok(), 'menunggu terlalu lama')
}
const last = () => states.at(-1)

/* ---------- Twitch ---------- */

const twitch = async (id = 'tw') => {
  let client
  onClient = (c) => {
    client = c
    c.reply = (d) => d.startsWith('JOIN') && c.send('@emote-only=0;room-id=1 :tmi.twitch.tv ROOMSTATE #rani\r\n')
  }
  const s = new m.TwitchService(id, url)
  open.push(s)
  await s.connect('https://www.twitch.tv/Rani')
  await until(() => last()?.state === 'connected')
  return { s, client }
}
const msg = (tags, text) => `@display-name=Budi;user-id=7;${tags} :budi!budi@budi.tmi.twitch.tv PRIVMSG #rani :${text}\r\n`
const notice = (tags, text = '') => `@display-name=Budi;user-id=7;login=budi;${tags} :tmi.twitch.tv USERNOTICE #rani${text && ` :${text}`}\r\n`

test('Twitch: komentar, emote, peran, bits, /me, dan pesan ganda', async () => {
  const { client } = await twitch()
  assert.ok(client.got.includes('JOIN #rani'))
  client.send(msg('id=1;badges=moderator/1,subscriber/3;emotes=25:3-7', '🔥🔥 Kappa a:b') + msg('id=1', 'ganda'))
  client.send(msg('id=2;bits=100', 'Cheer100 mantap') + msg('id=3', '\x01ACTION melambai\x01') + 'PING :x\r\n')
  await until(() => chats.length === 3)
  assert.equal(chats[0].role, 'mod')
  assert.deepEqual(chats[0].parts.map((p) => p.v ?? p.alt), ['🔥🔥 ', 'Kappa', ' a:b'])
  assert.match(chats[0].parts[1].url, /^https:\/\/static-cdn\.jtvnw\.net\/emoticons\/v2\/25\//)
  assert.deepEqual(chats[1].paid, { kind: 'superchat', amount: '100 Bits' })
  assert.equal(chats[2].text, 'melambai')
  await until(() => client.got.includes('PONG :x'))
})

test('Twitch: langganan, hadiah massal diumumkan sekali, dan raid', async () => {
  const { client } = await twitch()
  client.send(notice('id=1;msg-id=resub;msg-param-cumulative-months=5;msg-param-sub-plan=1000', 'lanjut terus'))
  client.send(notice('id=2;msg-id=submysterygift;msg-param-mass-gift-count=2;msg-param-sub-plan=1000;msg-param-community-gift-id=9'))
  for (const id of [3, 4]) client.send(notice(`id=${id};msg-id=subgift;msg-param-community-gift-id=9;msg-param-recipient-display-name=X`))
  client.send(notice('id=5;msg-id=raid;msg-param-viewerCount=42'))
  await until(() => chats.length === 4)
  assert.deepEqual(chats.map((c) => c.text), ['berlangganan 5 bulan dengan Tier 1', 'lanjut terus', 'menghadiahkan 2 langganan Tier 1', 'datang bersama 42 penonton'])
})

test('Twitch: menyambung ulang saat diminta, dan channel yang sama ditolak di baris lain', async () => {
  const { client } = await twitch()
  const other = new m.TwitchService('tw2', url)
  open.push(other)
  await other.connect('@RANI')
  assert.deepEqual([last().source, last().state], ['tw2', 'error'])
  client.send(':tmi.twitch.tv RECONNECT\r\n')
  await until(() => last().state === 'reconnecting')
  await new Promise((r) => setTimeout(r, 2000))
  await until(() => last().state === 'connected')
  await other.connect('ini bukan nama channel')
  assert.equal(last().state, 'error')
})

/* ---------- Kick ---------- */

const info = { id: 5, user: { username: 'Rani_Main' }, chatroom: { id: 668 }, livestream: { session_title: 'Mabar', viewer_count: 321 } }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const event = (name, data, channel = 'chatrooms.668.v2') => JSON.stringify({ event: name, data: JSON.stringify(data), channel })
const pusher = (c) => {
  c.reply = (d) => /subscribe/.test(d) && c.send(event('pusher_internal:subscription_succeeded', {}))
  c.send(event('pusher:connection_established', { socket_id: '1.1', activity_timeout: 120 }))
}
const kick = (fetcher) => {
  const s = new m.KickService('kc', fetcher, url)
  open.push(s)
  return s
}

test('Kick: komentar, emote, peran, langganan, dan Kicks', async () => {
  let client
  let asked
  onClient = (c) => pusher((client = c))
  await kick(async (u) => ((asked = u), json(info))).connect('https://kick.com/Rani_Main')
  await until(() => last().state === 'connected')
  assert.equal(asked, 'https://kick.com/api/v2/channels/rani-main')
  assert.deepEqual([last().username, last().title], ['Rani_Main', 'Mabar'])
  // Bentuk pesan diambil dari chat Kick asli
  const sender = { id: 57919, username: 'redmage', identity: { color: '#E9113C', badges: [{ type: 'subscriber', text: 'Subscriber', count: 43 }] } }
  const comment = event('App\\Events\\ChatMessageEvent', { id: 'a', chatroom_id: 668, content: 'gas [emote:37218:Clap]', type: 'message', sender })
  client.send(comment)
  client.send(comment)
  client.send(event('App\\Events\\SubscriptionEvent', { chatroom_id: 668, username: 'Yoga', months: 3 }))
  client.send(event('App\\Events\\GiftedSubscriptionsEvent', { gifter_username: 'Sari', gifted_usernames: ['a', 'b'] }))
  client.send(event('KicksGifted', { gift_transaction_id: 't', sender: { id: 1, username: 'Tono' }, gift: { name: 'Hell Yeah', amount: 10 } }, 'channel_5'))
  client.send(event('pusher:ping', {}))
  await until(() => chats.length === 3 && gifts.length === 1)
  assert.deepEqual([chats[0].text, chats[0].role, chats[0].parts[1].url], ['gas Clap', 'sub', 'https://files.kick.com/emotes/37218/fullsize'])
  assert.deepEqual(chats.slice(1).map((c) => c.text), ['berlangganan 3 bulan', 'menghadiahkan 2 langganan'])
  assert.equal(gifts[0].gift, 'Hell Yeah (10 Kicks)')
  assert.equal(stats.viewers, 321)
  await until(() => client.got.some((g) => g.includes('pusher:pong')))
})

test('Kick: ID chatroom dipakai langsung tanpa membuka kick.com, emote tampil sebagai teks', async () => {
  let client
  onClient = (c) => pusher((client = c))
  await kick(async () => assert.fail('kick.com tidak boleh dihubungi')).connect('668')
  await until(() => last().state === 'connected')
  assert.ok(client.got.some((g) => g.includes('chatrooms.668.v2')))
  client.send(event('App\\Events\\ChatMessageEvent', { id: 'b', content: '[emote:1:Clap]', sender: { id: 1, username: 'x' } }))
  await until(() => chats.length === 1)
  assert.deepEqual([chats[0].text, chats[0].parts], ['Clap', undefined])
})

test('Kick: pesan jelas saat diblokir, ditolak, tidak ada, atau tidak live', async () => {
  const cases = [
    [async () => { throw new TypeError('fetch failed') }, 'error', /provider/],
    [async () => new Response('<html>', { status: 403 }), 'error', /menolak/],
    [async () => json({}, 404), 'error', /tidak ditemukan/],
    [async () => json({ ...info, livestream: null }), 'offline', /tidak live/]
  ]
  for (const [fetcher, state, text] of cases) {
    await kick(fetcher).connect('rani')
    assert.equal(last().state, state)
    assert.match(last().message, text)
  }
})

test('Kick: kunci chat yang ditolak diganti dengan kunci terbaru', async () => {
  const asked = []
  onClient = (c) => (asked.length ? pusher(c) : c.send(event('pusher:error', { code: 4001, message: 'App key not in this cluster' })))
  await kick(async (u, init) => {
    if (!u.includes('realtime')) return json(info)
    asked.push(JSON.parse(init.body).capabilities.accepted_providers)
    return json({ data: { connections: [{ provider: 'pusher', credentials: { app_key: 'abcdef1234567890', cluster: 'eu' } }] } })
  }).connect('rani')
  await until(() => asked.length)
  await new Promise((r) => setTimeout(r, 1900))
  await until(() => last().state === 'connected')
  assert.deepEqual(asked, [[{ provider: 'pusher' }]])
})
