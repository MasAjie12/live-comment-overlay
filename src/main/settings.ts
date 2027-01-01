import { app } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import type { Settings } from '../shared/types'
import { OBS_DEFAULTS, cleanObs } from '../shared/obs'
import { cleanSources } from '../shared/sources'

const defaults: Settings = {
  sources: [
    { id: 'tiktok', platform: 'tiktok', input: '' },
    { id: 'youtube', platform: 'youtube', input: '' }
  ],
  mode: 'full',
  theme: 'dark',
  chatStyle: 'bubble',
  opacity: 0.92,
  fontSize: 13,
  hideAvatars: true,
  showLevel: true,
  showTeam: true,
  sourceStyle: 'logo',
  overlayEnabled: false,
  obs: OBS_DEFAULTS,
  dockEnabled: false,
  mobileEnabled: false,
  autoCheckUpdate: true,
  showJoin: true,
  showFollow: true,
  showShare: true,
  showGift: true,
  noAnimation: false,
  disableGpu: false,
  clickThrough: false
}

let cache: Settings | null = null
let timer: NodeJS.Timeout | null = null

const filePath = () => join(app.getPath('userData'), 'settings.json')

export function loadSettings(): Settings {
  if (cache) return cache
  try {
    const raw = JSON.parse(readFileSync(filePath(), 'utf8'))
    // Versi 1.1.x ke bawah hanya menyimpan satu username TikTok dan satu link YouTube
    const { username, youtubeInput, ...rest } = raw ?? {}
    const old = defaults.sources.map((s) => ({ ...s, input: String((s.platform === 'tiktok' ? username : youtubeInput) ?? '') }))
    cache = { ...defaults, ...rest, obs: cleanObs(rest.obs), sources: cleanSources(rest.sources, old) }
  } catch {
    cache = { ...defaults }
  }
  // clickThrough tidak dipulihkan saat start agar user tidak "terkunci" di luar overlay
  cache!.clickThrough = false
  return cache!
}

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback

export function saveSettings(patch: Partial<Settings>): Settings {
  const cur = loadSettings()
  const next: Settings = { ...cur }

  if (patch.sources) next.sources = cleanSources(patch.sources, cur.sources)
  if (patch.mode === 'full' || patch.mode === 'compact') next.mode = patch.mode
  if (patch.theme === 'dark' || patch.theme === 'light') next.theme = patch.theme
  if (patch.chatStyle === 'bubble' || patch.chatStyle === 'compact') next.chatStyle = patch.chatStyle
  if ('opacity' in patch) next.opacity = clamp(patch.opacity, 0.3, 1, cur.opacity)
  if ('fontSize' in patch) next.fontSize = clamp(patch.fontSize, 11, 20, cur.fontSize)
  if (typeof patch.hideAvatars === 'boolean') next.hideAvatars = patch.hideAvatars
  if (typeof patch.showLevel === 'boolean') next.showLevel = patch.showLevel
  if (typeof patch.showTeam === 'boolean') next.showTeam = patch.showTeam
  if (patch.sourceStyle === 'text' || patch.sourceStyle === 'logo') next.sourceStyle = patch.sourceStyle
  if (typeof patch.overlayEnabled === 'boolean') next.overlayEnabled = patch.overlayEnabled
  if (typeof patch.overlayToken === 'string' && /^[0-9a-f]{32}$/.test(patch.overlayToken)) next.overlayToken = patch.overlayToken
  if (patch.obs) next.obs = cleanObs(patch.obs, cur.obs)
  if (typeof patch.dockEnabled === 'boolean') next.dockEnabled = patch.dockEnabled
  if (typeof patch.dockToken === 'string' && /^[0-9a-f]{32}$/.test(patch.dockToken)) next.dockToken = patch.dockToken
  if (typeof patch.mobileEnabled === 'boolean') next.mobileEnabled = patch.mobileEnabled
  if (typeof patch.mobileToken === 'string' && /^[a-z0-9]{10}$/.test(patch.mobileToken)) next.mobileToken = patch.mobileToken
  if (typeof patch.autoCheckUpdate === 'boolean') next.autoCheckUpdate = patch.autoCheckUpdate
  if (typeof patch.showJoin === 'boolean') next.showJoin = patch.showJoin
  if (typeof patch.showFollow === 'boolean') next.showFollow = patch.showFollow
  if (typeof patch.showShare === 'boolean') next.showShare = patch.showShare
  if (typeof patch.showGift === 'boolean') next.showGift = patch.showGift
  if (typeof patch.noAnimation === 'boolean') next.noAnimation = patch.noAnimation
  if (typeof patch.disableGpu === 'boolean') next.disableGpu = patch.disableGpu
  if (typeof patch.clickThrough === 'boolean') next.clickThrough = patch.clickThrough
  if (patch.bounds) next.bounds = patch.bounds
  if (typeof patch.signApiKey === 'string') next.signApiKey = patch.signApiKey.trim().slice(0, 200) || undefined

  cache = next
  if (timer) clearTimeout(timer)
  timer = setTimeout(flushSettings, 400)
  return next
}

export function flushSettings(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (!cache) return
  try {
    writeFileSync(filePath(), JSON.stringify(cache, null, 2), 'utf8')
  } catch {
    /* abaikan */
  }
}
