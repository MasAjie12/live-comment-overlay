import type { ConnState } from '../../shared/types'

const nf = new Intl.NumberFormat('id-ID')
const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })

export function fmt(n: number): string {
  return n < 10000 ? nf.format(n) : compact.format(n)
}

export const STATE_LABEL: Record<ConnState, string> = {
  idle: 'Belum terhubung',
  connecting: 'Menghubungkan…',
  connected: 'Live',
  reconnecting: 'Menyambung ulang…',
  offline: 'Tidak live',
  ended: 'Live berakhir',
  error: 'Gagal'
}

export const isBusy = (s: ConnState): boolean => s === 'connecting' || s === 'connected' || s === 'reconnecting'
