import type { FeedRow, PaidInfo, Platform, Role } from '../shared/types'
import type { ObsConfig } from '../shared/obs'

export const TIKTOK_PATH: string
export const PLATFORM: Record<Platform, { name: string; short: string; logo?: [path: string, color: string] }>
export const ROLE: Record<Role, string>
export const ICONS: Record<'gift' | 'follow' | 'share', string>
export const NOTICE_TEXT: Record<'follow' | 'share', string>
export function hueOf(key: string): number
export function levelTier(n: number): number
export function teamTier(n: number): number
export function paidLabel(p: PaidInfo): string

export interface Feed {
  add(rows: FeedRow[], animate?: boolean): number
  clear(source?: string): void
  setConfig(cfg: ObsConfig): void
  destroy(): void
}
export function createFeed(root: HTMLElement, cfg: ObsConfig, fit?: boolean): Feed
