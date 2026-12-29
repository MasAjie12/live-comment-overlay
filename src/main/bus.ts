import type { Batch, StatusPayload } from '../shared/types'

/**
 * Jalur sederhana untuk meneruskan data live (TikTok / YouTube) ke pihak lain di main process,
 * mis. server overlay OBS dan halaman HP. Pendengar tidak boleh mengubah isi data.
 */
function channel<T>() {
  const listeners = new Set<(v: T) => void>()
  return {
    publish(v: T): void {
      for (const l of listeners) {
        try {
          l(v)
        } catch {
          /* satu pendengar yang error tidak boleh mengganggu yang lain */
        }
      }
    },
    on(l: (v: T) => void): () => void {
      listeners.add(l)
      return () => void listeners.delete(l)
    }
  }
}

const batches = channel<Batch>()
const statuses = channel<StatusPayload>()

export const publishBatch = batches.publish
export const onBatch = batches.on
export const publishStatus = statuses.publish
export const onStatus = statuses.on
