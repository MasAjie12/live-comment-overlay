import type { ChatPart, Role } from '../shared/types'
import { ChatError, ChatSocket } from './chatSocket'

/** Chat Twitch boleh dibaca tanpa login dengan nama justinfan + angka */
const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443'
const JOIN_TIMEOUT_MS = 8000

export interface IrcMessage {
  tags: Record<string, string>
  nick: string
  command: string
  text: string
}

const UNESCAPE: Record<string, string> = { s: ' ', ':': ';', r: '', n: ' ', '\\': '\\' }

export function parseIrc(line: string): IrcMessage | null {
  const m = line.match(/^(?:@(\S+) )?(?::(\S+) )?(\S+)(?: (.*))?$/)
  if (!m) return null
  const tags: Record<string, string> = {}
  for (const pair of m[1]?.split(';') ?? []) {
    const i = pair.indexOf('=')
    tags[pair.slice(0, i)] = pair.slice(i + 1).replace(/\\(.)/g, (_, c) => UNESCAPE[c] ?? c)
  }
  const rest = ` ${m[4] ?? ''}`
  const at = rest.indexOf(' :')
  return { tags, nick: m[2]?.split('!')[0] ?? '', command: m[3], text: at < 0 ? '' : rest.slice(at + 2) }
}

/** Posisi emote dari Twitch dihitung per karakter Unicode, bukan per unit UTF-16 */
export function emoteParts(text: string, tag: string | undefined): ChatPart[] | undefined {
  if (!tag) return undefined
  const spots = tag
    .split('/')
    .flatMap((e) => {
      const [id, ranges = ''] = e.split(':')
      return ranges.split(',').map((r) => ({ id, from: Number(r.split('-')[0]), to: Number(r.split('-')[1]) }))
    })
    .filter((s) => /^[\w-]+$/.test(s.id) && s.to >= s.from)
    .sort((a, b) => a.from - b.from)
  const chars = Array.from(text)
  const parts: ChatPart[] = []
  let at = 0
  for (const s of spots) {
    if (s.from < at || s.to >= chars.length) continue
    if (s.from > at) parts.push({ t: 'text', v: chars.slice(at, s.from).join('') })
    parts.push({ t: 'emoji', url: `https://static-cdn.jtvnw.net/emoticons/v2/${s.id}/default/dark/2.0`, alt: chars.slice(s.from, s.to + 1).join('') })
    at = s.to + 1
  }
  if (!parts.length) return undefined
  if (at < chars.length) parts.push({ t: 'text', v: chars.slice(at).join('') })
  return parts
}

export function roleOf(badges: string | undefined): Role | undefined {
  const has = (...names: string[]) => names.some((n) => `,${badges}`.includes(`,${n}/`))
  if (has('broadcaster')) return 'host'
  if (has('moderator', 'lead_moderator')) return 'mod'
  if (has('vip')) return 'vip'
  return has('subscriber', 'founder') ? 'sub' : undefined
}

const tierOf = (plan: string | undefined): string => (plan === 'Prime' ? 'Prime' : `Tier ${plan === '3000' ? 3 : plan === '2000' ? 2 : 1}`)

export class TwitchService extends ChatSocket {
  protected readonly platform = 'twitch'
  protected readonly ping = 'PING :lco'
  private joinTimer: NodeJS.Timeout | null = null
  /** Hadiah langganan massal yang sudah diumumkan; rincian per penerimanya dilewati */
  private massGifts = new Set<string>()

  constructor(
    source: string,
    private url = IRC_URL
  ) {
    super(source)
  }

  protected parse(input: string): string | null {
    const name = input.match(/twitch\.tv\/(?:popout\/|moderator\/)?(\w+)/i)?.[1] ?? input.replace(/^[@#]/, '')
    return /^\w{2,25}$/.test(name) ? name.toLowerCase() : null
  }

  protected async prepare(): Promise<string> {
    return this.url
  }

  protected onOpen(): void {
    this.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
    this.send(`NICK justinfan${10_000 + Math.floor(Math.random() * 80_000)}`)
    this.send(`JOIN #${this.channel}`)
    // Twitch tidak menjawab apa pun bila channel tidak ada
    this.joinTimer = setTimeout(() => this.fail(new ChatError('error', 'Channel Twitch tidak ditemukan. Periksa namanya.')), JOIN_TIMEOUT_MS)
  }

  protected onConnected(): void {
    if (this.joinTimer) clearTimeout(this.joinTimer)
  }

  protected onClosed(): void {
    if (this.joinTimer) clearTimeout(this.joinTimer)
  }

  protected reset(): void {
    this.massGifts.clear()
  }

  protected onMessage(raw: string): void {
    for (const line of raw.split('\r\n')) if (line) this.onLine(line)
  }

  private onLine(line: string): void {
    const m = parseIrc(line)
    if (!m) return
    const { command: cmd, tags } = m
    if (cmd === 'PING') return this.send(`PONG :${m.text}`)
    const type = tags['msg-id'] ?? ''
    if (!/^\d+$/.test(cmd)) this.count(cmd === 'USERNOTICE' || cmd === 'NOTICE' ? `${cmd} ${type}` : cmd, cmd !== 'USERNOTICE' || type in this.notices, line)
    if (cmd === 'ROOMSTATE') return this.ready()
    if (cmd === 'RECONNECT') return this.drop('diminta Twitch')
    if (cmd === 'NOTICE' && /suspended|banned/.test(type)) return this.fail(new ChatError('error', 'Channel Twitch ini tidak tersedia.'))
    if (cmd !== 'PRIVMSG' && cmd !== 'USERNOTICE') return
    if (this.isDuplicate(tags.id)) return

    const login = tags.login || m.nick
    const nick = tags['display-name'] || login
    const user = tags['user-id'] || login
    if (cmd === 'USERNOTICE') {
      const text = this.notices[type]?.(tags)
      if (text) this.pushSpecial(user, nick, text[0], text[1])
      if (!m.text) return
    }
    // "/me" dikirim sebagai \x01ACTION ...\x01
    const text = m.text.replace(/^\x01ACTION (.*)\x01$/, '$1')
    const bits = Number(tags.bits)
    this.pushChat({
      user,
      nick,
      text,
      parts: emoteParts(text, tags.emotes),
      role: roleOf(tags.badges),
      paid: bits > 0 ? { kind: 'superchat', amount: `${bits} Bits` } : undefined
    })
  }

  /** Pemberitahuan Twitch: [label, isi]. undefined = tidak ditampilkan */
  private readonly notices: Record<string, (t: Record<string, string>) => [string, string] | undefined> = {
    sub: (t) => ['Subscribe', `berlangganan dengan ${tierOf(t['msg-param-sub-plan'])}`],
    resub: (t) => ['Subscribe', `berlangganan ${t['msg-param-cumulative-months'] || 1} bulan dengan ${tierOf(t['msg-param-sub-plan'])}`],
    submysterygift: (t) => {
      const id = t['msg-param-community-gift-id'] || t['msg-param-origin-id']
      if (id) this.massGifts.add(id)
      return ['Hadiah sub', `menghadiahkan ${t['msg-param-mass-gift-count'] || 1} langganan ${tierOf(t['msg-param-sub-plan'])}`]
    },
    subgift: (t) => {
      if (this.massGifts.has(t['msg-param-community-gift-id'] || t['msg-param-origin-id'])) return undefined
      return ['Hadiah sub', `menghadiahkan langganan ke ${t['msg-param-recipient-display-name'] || 'penonton'}`]
    },
    raid: (t) => ['Raid', `datang bersama ${Number(t['msg-param-viewerCount']) || 0} penonton`],
    announcement: () => undefined
  }
}
