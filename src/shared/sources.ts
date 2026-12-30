import type { ConnState, Platform, Source } from './types'

/** Batas jumlah live yang bisa dipantau bersamaan; setiap live memakai satu koneksi sendiri */
export const MAX_SOURCES = 6
export const PLATFORM_NAME: Record<Platform, string> = { tiktok: 'TikTok', youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' }
export const PLATFORMS = Object.keys(PLATFORM_NAME) as Platform[]

export const isBusy = (s: ConnState | undefined): boolean => s === 'connecting' || s === 'connected' || s === 'reconnecting'

/**
 * Nomor pembeda bila dua live atau lebih di platform yang sama sedang aktif (mis. YouTube 1 dan YouTube 2).
 * Nomornya mengikuti urutan di daftar, jadi tidak berubah saat live lain putus lalu tersambung lagi.
 */
export function sourceNo(sources: Source[], stateOf: (id: string) => ConnState | undefined, id: string): number | undefined {
  const me = sources.find((s) => s.id === id)
  if (!me) return undefined
  const same = sources.filter((s) => s.platform === me.platform)
  return same.filter((s) => isBusy(stateOf(s.id))).length > 1 ? same.indexOf(me) + 1 : undefined
}

/** Bersihkan daftar dari berkas pengaturan. Selalu tersisa minimal satu live. */
export function cleanSources(raw: unknown, fallback: Source[]): Source[] {
  if (!Array.isArray(raw)) return fallback
  const out: Source[] = []
  for (const r of raw) {
    if (!PLATFORMS.includes(r?.platform) || !/^[\w-]{1,24}$/.test(String(r.id))) continue
    if (out.length >= MAX_SOURCES || out.some((s) => s.id === String(r.id))) continue
    out.push({ id: String(r.id), platform: r.platform, input: String(r.input ?? '').slice(0, 200) })
  }
  return out.length ? out : fallback
}
