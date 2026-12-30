/**
 * Sambungan data langsung dari aplikasi (Server-Sent Events) yang selalu mencoba tersambung kembali:
 * setelah aplikasi ditutup lalu dibuka lagi, komputer sleep, atau HP terkunci.
 */
const STALE_MS = 40_000

export function openStream(handlers) {
  const token = new URLSearchParams(location.search).get('token') || ''
  let es = null
  let last = 0
  let version = ''
  let retry = null

  function open() {
    if (retry) clearTimeout(retry)
    retry = null
    if (es) es.close()
    last = Date.now()
    es = new EventSource('/events?token=' + encodeURIComponent(token))
    es.onerror = () => {
      handlers.down?.()
      // EventSource menyerah total bila server membalas error; coba lagi sendiri
      if (es.readyState === EventSource.CLOSED && !retry) retry = setTimeout(open, 4000)
    }
    for (const name of ['init', 'rows', 'config', 'stats', 'status', 'clear', 'pin', 'ping']) {
      es.addEventListener(name, (ev) => {
        last = Date.now()
        const data = JSON.parse(ev.data)
        if (name === 'init') {
          // Aplikasi sudah diperbarui: muat ulang agar halaman ikut versi baru
          if (version && version !== data.version) return location.reload()
          version = data.version
        }
        handlers[name]?.(data)
      })
    }
  }

  const check = () => {
    if (Date.now() - last > STALE_MS) open()
  }
  setInterval(check, 10_000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  open()
}
