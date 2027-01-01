import type { FeedRow, PaidInfo, Platform, Role } from '../shared/types'
import type { ObsConfig } from '../shared/obs'

export const TIKTOK_PATH: string
export const PLATFORM: Record<Platform, { name: string; short: string; logo?: [path: string, color: string] }>
export const ROLE: Record<Role, string>
export const ICONS: Record<'gift' | 'follow' | 'share' | 'pin', string>
export const NOTICE_TEXT: Record<'follow' | 'share', string>
export function hueOf(key: string): number
export function levelTier(n: number): number
export function teamTier(n: number): number
export function paidLabel(p: PaidInfo): string

export interface Feed {
  add(rows: FeedRow[], animate?: boolean): number
  /** Komentar yang tetap tampil di atas daftar; null = lepas */
  setPin(row: FeedRow | null, animate?: boolean): void
  clear(source?: string): void
  setConfig(cfg: ObsConfig): void
  destroy(): void
}
export function createFeed(root: HTMLElement, cfg: ObsConfig, fit?: boolean, decorate?: (row: HTMLElement, r: FeedRow) => void): Feed
