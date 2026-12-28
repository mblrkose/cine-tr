/**
 * Player.tsx — HLS.js tabanli video oynatici.
 * - Kaynak URL'i baslik gerektiriyorsa worker proxy uzerinden yukler.
 * - Altyazi parcalarini <track> olarak ekler, secim menusu saglar.
 * - Ilerlemeyi periyodik olarak disari bildirir (gecmis icin).
 */
import { useEffect, useRef, useState, useCallback } from 'react'
import Hls from 'hls.js'
import type { SubtitleCandidate } from '../lib/subtitle'
import { fetchSubtitleAsVtt, vttBlobUrl, langLabel } from '../lib/subtitle'
import { getProxyConfig, isProxyable, resolveProxyUrl } from '../sources/proxy'
import { createHlsLoaderClass, streamLoaderOptions } from './hlsProxyLoader'
import type { SourceStream } from '../sources'

interface PlayerProps {
  stream: SourceStream
  subtitles: SubtitleCandidate[]
  subtitleLang: 'auto' | 'tr' | 'en'
  title: string
  poster?: string | null
  startAt?: number
  onProgress?: (current: number, duration: number) => void
  onEnded?: () => void
  onError?: (message: string) => void
  autoPlay?: boolean
}

interface HlsLevelOption {
  index: number
  label: string
}

export function Player({
  stream, subtitles, subtitleLang, title, poster, startAt, onProgress, onEnded, onError, autoPlay = true,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [levels, setLevels] = useState<HlsLevelOption[]>([])
  const [level, setLevel] = useState<number>(-1)
  const [subIndex, setSubIndex] = useState<number>(-1)
  const [subUrl, setSubUrl] = useState<string | null>(null)
  const [subMenu, setSubMenu] = useState(false)
  const [settingsMenu, setSettingsMenu] = useState(false)
  const [subError, setSubError] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const blobUrlRef = useRef<string | null>(null)

  const cfg = getProxyConfig()
  const workerUrl = cfg.workerUrl?.trim() || ''
  const usePublic = cfg.usePublic
  /** gelistirme modunda vite /dev-proxy'yi kullan */
  const devProxyBase = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
    ? `${window.location.origin}/dev-proxy`
    : ''

  const proxied = useCallback((url: string) => {
    if (!isProxyable(url)) return url
    const ref = stream.headers.Referer || stream.headers.referer
    const ua = stream.headers['User-Agent'] || stream.headers['user-agent']
    // oncelik: kendi worker -> dev proxy (localhost) -> dogrudan
    if (workerUrl) {
      const base = workerUrl.replace(/\/+$/, '')
      const q = new URLSearchParams({ url })
      if (ref) q.set('ref', ref)
      if (ua) q.set('ua', ua)
      return `${base}/proxy?${q.toString()}`
    }
    if (devProxyBase) {
      const q = new URLSearchParams({ url })
      if (ref) q.set('ref', ref)
      if (ua) q.set('ua', ua)
      return `${devProxyBase}?${q.toString()}`
    }
    return url
  }, [workerUrl, devProxyBase, stream.headers])

  // ---- video kaynagi ----
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let destroyed = false
    const isHls = stream.type === 'hls' || /\.m3u8|\.txt(\?|$)/i.test(stream.url)

    if (isHls && Hls.isSupported()) {
      const loader = createHlsLoaderClass(streamLoaderOptions(stream, workerUrl, usePublic))
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        loader,
      })
      hlsRef.current = hls
      hls.loadSource(proxied(stream.url))
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        if (destroyed) return
        const opts = (data.levels || []).map((l, i) => ({
          index: i,
          label: l.height ? `${l.height}p` : `${Math.round((l.bitrate || 0) / 1000)} kbps`,
        }))
        setLevels(opts)
        if (autoPlay) video.play().catch(() => undefined)
      })
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (destroyed) return
        if (data.fatal) {
          onError?.(`HLS: ${data.type} / ${data.details}`)
        }
      })
      return () => {
        destroyed = true
        hls.destroy()
        hlsRef.current = null
      }
    }

    // Native HLS (Safari) veya MP4
    video.src = proxied(stream.url)
    if (autoPlay) video.play().catch(() => undefined)
    return () => {
      destroyed = true
      video.removeAttribute('src')
      video.load()
    }
  }, [stream.url, stream.type, proxied, autoPlay, onError])

  // ---- ilk acilis: kalinan yerden devam ----
  useEffect(() => {
    const video = videoRef.current
    if (!video || !startAt) return
    const onLoaded = () => {
      if (startAt > 5 && startAt < (video.duration || Infinity) - 10) video.currentTime = startAt
    }
    video.addEventListener('loadedmetadata', onLoaded, { once: true })
    return () => video.removeEventListener('loadedmetadata', onLoaded)
  }, [startAt])

  // ---- video olaylari ----
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      setCurrent(video.currentTime)
      if (video.buffered.length) setBuffered(video.buffered.end(video.buffered.length - 1))
    }
    const onDur = () => setDuration(video.duration || 0)
    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
    const onEnd = () => { setIsPlaying(false); onEnded?.() }
    const onErr = () => onError?.('video elementi kaynagi yukleyemedi')
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('durationchange', onDur)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('ended', onEnd)
    video.addEventListener('error', onErr)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('durationchange', onDur)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('ended', onEnd)
      video.removeEventListener('error', onErr)
    }
  }, [onEnded, onError])

  // ---- ilerleme bildirimi ----
  useEffect(() => {
    if (!onProgress) return
    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (video && video.currentTime > 2) onProgress(video.currentTime, video.duration || 0)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [onProgress])

  // ---- altyazi yukle ----
  const userPickedSub = useRef(false)
  useEffect(() => {
    setSubIndex(-1)
    setSubError(null)
    userPickedSub.current = false
  }, [stream.url])

  const selectSubtitle = useCallback(async (c: SubtitleCandidate | null, auto = false) => {
    const video = videoRef.current
    setSubMenu(false)
    if (!auto) userPickedSub.current = true
    if (!c) {
      setSubIndex(-1)
      for (const t of Array.from(video?.textTracks || [])) t.mode = 'disabled'
      return
    }
    try {
      // kaynak altyazilari referer/UA isteyebilir: proxy gerekebilir (dev-proxy veya worker)
      const needProxy = c.origin === 'source' && Object.keys(c.headers || {}).length > 0 && !!resolveProxyUrl(c.url, c.headers || {})
      const fetchFn = needProxy
        ? (url: string, headers?: Record<string, string>) => {
            const p = resolveProxyUrl(url, headers || {})
            return fetch(p || url)
          }
        : undefined
      const vtt = await fetchSubtitleAsVtt(c, fetchFn)
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current)
      const blobUrl = vttBlobUrl(vtt)
      blobUrlRef.current = blobUrl
      setSubUrl(blobUrl)
      setSubIndex(subtitles.indexOf(c))
      window.setTimeout(() => {
        if (!video) return
        for (const t of Array.from(video.textTracks)) t.mode = 'disabled'
        const tracks = Array.from(video.textTracks)
        const track = tracks.find((t) => t.label === c.label) || tracks[tracks.length - 1]
        if (track) track.mode = 'showing'
      }, 150)
    } catch (e) {
      setSubError(e instanceof Error ? e.message : 'altyazi yuklenemedi')
    }
  }, [subtitles])

  // Altyazilar gelince ilk tercih edileni otomatik sec (TR varsa TR, yoksa EN, yoksa ilk)
  useEffect(() => {
    if (!subtitles.length || subIndex >= 0 || userPickedSub.current) return
    const best = subtitles.slice().sort((a, b) => b.score - a.score)[0]
    if (best) void selectSubtitle(best, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtitles])

  // ---- oynatma kontrolleri ----
  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) v.play().catch(() => undefined)
    else v.pause()
  }
  const seek = (t: number) => {
    const v = videoRef.current
    if (v) v.currentTime = t
  }
  const toggleFull = () => {
    const el = videoRef.current?.parentElement
    if (!document.fullscreenElement) {
      el?.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => undefined)
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => undefined)
    }
  }
  const setHlsLevel = (idx: number) => {
    setLevel(idx)
    if (hlsRef.current) hlsRef.current.currentLevel = idx
    setSettingsMenu(false)
  }

  const fmt = (s: number) => {
    if (!isFinite(s) || s < 0) return '0:00'
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = Math.floor(s % 60)
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
  }

  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0

  return (
    <div className="relative w-full bg-black rounded-2xl overflow-hidden group select-none" data-player>
      <video
        ref={videoRef}
        className="w-full max-h-[78vh] aspect-video bg-black"
        poster={poster || undefined}
        playsInline
        crossOrigin="anonymous"
        title={title}
      >
        {subUrl && (
          <track
            kind="subtitles"
            src={subUrl}
            srcLang={subIndex >= 0 ? subtitles[subIndex]?.lang : 'und'}
            label={subIndex >= 0 ? (langLabel(subtitles[subIndex]?.lang || '') || subtitles[subIndex]?.label || 'Subtitles') : 'Subtitles'}
            default
          />
        )}
      </video>

      {/* sag ust: altyazi + ayarlar */}
      <div className="absolute top-3 right-3 flex gap-2 opacity-90">
        <button
          onClick={() => { setSubMenu((x) => !x); setSettingsMenu(false) }}
          className="rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium hover:bg-black/90"
          aria-label="Altyazi"
        >
          CC {subIndex >= 0 && subtitles[subIndex] ? `· ${langLabel(subtitles[subIndex].lang)}` : ''}
        </button>
        <button
          onClick={() => { setSettingsMenu((x) => !x); setSubMenu(false) }}
          className="rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium hover:bg-black/90"
          aria-label="Ayarlar"
        >
          ⚙ {level >= 0 ? levels.find((l) => l.index === level)?.label : 'Auto'}
        </button>
      </div>

      {subMenu && (
        <div className="absolute top-12 right-3 w-64 max-h-72 overflow-auto rounded-xl bg-black/90 border border-white/10 p-1 text-xs">
          <button
            onClick={() => selectSubtitle(null)}
            className={`w-full text-left px-3 py-2 rounded-lg ${subIndex < 0 ? 'bg-accent/30' : 'hover:bg-white/10'}`}
          >
            Altyazı kapalı
          </button>
          {subtitles.length === 0 && <div className="px-3 py-2 text-white/50">Altyazı bulunamadı</div>}
          {subtitles.map((c) => (
            <button
              key={c.id}
              onClick={() => selectSubtitle(c)}
              className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 ${subIndex === subtitles.indexOf(c) ? 'bg-accent/30' : 'hover:bg-white/10'}`}
            >
              <span className="truncate">{langLabel(c.lang)} <span className="text-white/45">· {c.label}</span></span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10">{c.origin === 'source' ? 'kaynak' : 'OS'}</span>
            </button>
          ))}
          {subError && <div className="px-3 py-2 text-rose-400">{subError}</div>}
        </div>
      )}
      {settingsMenu && (
        <div className="absolute top-12 right-3 w-44 rounded-xl bg-black/90 border border-white/10 p-1 text-xs">
          <div className="px-3 py-1.5 text-white/50">Kalite</div>
          <button onClick={() => setHlsLevel(-1)} className={`w-full text-left px-3 py-2 rounded-lg ${level < 0 ? 'bg-accent/30' : 'hover:bg-white/10'}`}>Auto</button>
          {levels.map((l) => (
            <button key={l.index} onClick={() => setHlsLevel(l.index)} className={`w-full text-left px-3 py-2 rounded-lg ${level === l.index ? 'bg-accent/30' : 'hover:bg-white/10'}`}>{l.label}</button>
          ))}
        </div>
      )}

      {/* alt kontrol cubugu */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-4 pb-3 pt-10">
        <input
          type="range"
          min={0}
          max={duration || 100}
          step={0.1}
          value={current}
          onChange={(e) => seek(Number(e.target.value))}
          className="w-full h-1.5 appearance-none rounded-full outline-none cursor-pointer"
          style={{ background: `linear-gradient(to right, #f43f5e ${pct}%, rgba(255,255,255,.35) ${pct}%, rgba(255,255,255,.15) ${bufPct}%, rgba(255,255,255,.15) ${bufPct}%)` }}
          aria-label="Ilerleme"
        />
        <div className="mt-2 flex items-center gap-3 text-xs">
          <button onClick={togglePlay} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20" aria-label={isPlaying ? 'Duraklat' : 'Oynat'}>
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button onClick={() => { const v = videoRef.current; if (v) { v.muted = !v.muted; setMuted(v.muted) } }} className="hover:text-white text-white/80" aria-label="Ses">
            {muted ? '🔇' : '🔊'}
          </button>
          <span className="tabular-nums text-white/80">{fmt(current)} / {fmt(duration)}</span>
          <span className="ml-auto text-white/50 hidden sm:inline">{stream.name} · {stream.quality}</span>
          <button onClick={toggleFull} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20" aria-label="Tam ekran">
            {isFullscreen ? '⤢' : '⛶'}
          </button>
        </div>
      </div>
    </div>
  )
}
