import { MAX_SOURCES, PLATFORM_NAME } from '../shared/sources'
import type { Platform, Settings, SourceDiag } from '../shared/types'
import { loadSettings, saveSettings } from './settings'
import { ChatSocket } from './chatSocket'
import { KickService } from './kick'
import { TikTokService } from './tiktok'
import { TwitchService } from './twitch'
import { YouTubeService } from './youtube'

const SERVICES = { tiktok: TikTokService, youtube: YouTubeService, twitch: TwitchService, kick: KickService }

/** Daftar live yang dipantau. Setiap live punya koneksi sendiri, jadi gangguan di satu live tidak memengaruhi yang lain. */
export class Sources {
  private services = new Map<string, TikTokService | YouTubeService | ChatSocket>()

  private find(id: string) {
    return loadSettings().sources.find((s) => s.id === id)
  }

  async connect(id: string, input: string): Promise<void> {
    const src = this.find(id)
    if (!src) return
    saveSettings({ sources: loadSettings().sources.map((s) => (s.id === id ? { ...s, input } : s)) })
    let service = this.services.get(id)
    if (!service) {
      service = new SERVICES[src.platform](id)
      this.services.set(id, service)
    }
    await service.connect(input)
  }

  disconnect(id: string): void {
    this.services.get(id)?.disconnect()
  }

  add(platform: Platform): Settings {
    const { sources } = loadSettings()
    if (sources.length >= MAX_SOURCES || !Object.hasOwn(PLATFORM_NAME, platform)) return loadSettings()
    // ID tidak pernah dipakai ulang, supaya komentar dari live yang sudah dihapus tidak tertukar
    const id = `${platform.slice(0, 2)}${Date.now().toString(36)}`
    return saveSettings({ sources: [...sources, { id, platform, input: '' }] })
  }

  remove(id: string): Settings {
    const { sources } = loadSettings()
    if (sources.length <= 1) return loadSettings()
    this.disconnect(id)
    this.services.delete(id)
    return saveSettings({ sources: sources.filter((s) => s.id !== id) })
  }

  onResume(): void {
    for (const s of this.services.values()) if (!(s instanceof YouTubeService)) s.onResume()
  }

  diag(): SourceDiag[] {
    return loadSettings().sources.flatMap((s) => {
      const service = this.services.get(s.id)
      return service instanceof TikTokService ? [{ id: s.id, name: s.input, diag: service.getDiag() }] : []
    })
  }

  youtubeReport(): string {
    const reports = [...this.services.values()].filter((s) => s instanceof YouTubeService).map((s) => (s as YouTubeService).getReport())
    return reports.join('\n\n==============================\n\n') || 'Belum ada live YouTube yang dihubungkan.'
  }

  chatReport(): string {
    const reports = [...this.services.values()].flatMap((s) => (s instanceof ChatSocket ? [s.getReport()] : []))
    return reports.join('\n\n') || 'Belum ada live Twitch atau Kick yang dihubungkan.'
  }

  dispose(): void {
    for (const s of this.services.values()) s.dispose()
  }
}
