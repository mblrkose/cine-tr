/** Library.tsx — Listem, Gecmis, Izlediklerim sayfalari. */
import { Link, useNavigate } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { useStore, type MediaRef } from '../lib/store'
import { translate } from '../lib/i18n'
import type { TmdbItem } from '../lib/tmdb'

function itemFrom(e: { id: string; type: 'movie' | 'tv'; title: string; poster: string | null; year: string; rating?: number }): TmdbItem {
  return {
    id: Number(e.id), media_type: e.type, title: e.title, overview: '', poster: e.poster,
    backdrop: null, year: e.year, rating: e.rating ?? 0,
  }
}

export function MyListPage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  const list = useStore((s) => s.watchlist)
  const toggle = useStore((s) => s.toggleWatchlist)

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 py-8 fade-in">
      <h1 className="text-2xl font-bold mb-6">{t('nav_mylist')} <span className="text-white/35 text-base font-normal">· {list.length}</span></h1>
      {list.length === 0 ? (
        <div className="text-white/50 text-sm">{t('my_list_empty')}</div>
      ) : (
        <div className="flex flex-wrap gap-4">
          {list.map((w) => (
            <div key={`${w.type}-${w.id}`} className="relative w-[calc(50%-8px)] sm:w-[150px] md:w-[168px] group">
              <Link to={`/title/${w.type}/${w.id}`} className="block">
                <div className="aspect-[2/3] rounded-xl overflow-hidden bg-panel border border-edge">
                  {w.poster ? <img src={w.poster} alt={w.title} loading="lazy" className="h-full w-full object-cover" /> : null}
                </div>
                <div className="mt-1.5 text-sm font-medium line-clamp-1">{w.title}</div>
                <div className="text-xs text-white/45">{w.year} · {w.type === 'tv' ? t('search_tv') : t('search_movies')}</div>
              </Link>
              <button
                onClick={() => toggle(w)}
                className="absolute top-2 right-2 rounded-lg bg-black/75 px-2 py-1 text-xs text-white/70 hover:text-white opacity-0 group-hover:opacity-100 transition"
                title={t('remove')}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function HistoryPage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  const history = useStore((s) => s.history)
  const removeHistory = useStore((s) => s.removeHistory)
  const clearHistory = useStore((s) => s.clearHistory)

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 py-8 fade-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">{t('nav_history')} <span className="text-white/35 text-base font-normal">· {history.length}</span></h1>
        {history.length > 0 && (
          <button onClick={clearHistory} className="btn-ghost text-xs">{t('clear_history')}</button>
        )}
      </div>
      {history.length === 0 ? (
        <div className="text-white/50 text-sm">{t('history_empty')}</div>
      ) : (
        <div className="space-y-2.5">
          {history.map((h) => {
            const pct = h.duration > 0 ? Math.min(100, (h.progress / h.duration) * 100) : 0
            const href = h.type === 'tv'
              ? `/watch/tv/${h.id}?season=${h.season ?? 1}&episode=${h.episode ?? 1}`
              : `/watch/movie/${h.id}`
            return (
              <div key={`${h.type}-${h.id}-${h.season ?? 0}-${h.episode ?? 0}`} className="card-surface p-3 flex items-center gap-3">
                <Link to={`/title/${h.type}/${h.id}`} className="w-12 h-[72px] shrink-0 rounded-lg overflow-hidden bg-black/40">
                  {h.poster ? <img src={h.poster} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{h.title}{h.type === 'tv' ? ` · S${h.season}E${h.episode}` : ''}</div>
                  <div className="text-xs text-white/45 mb-1.5">
                    {new Date(h.at).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')}
                    {h.provider ? ` · ${h.provider}` : ''}
                  </div>
                  <div className="h-1 rounded bg-white/10 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
                </div>
                <Link to={href} className="btn-primary text-xs py-1.5 shrink-0">▶ {t('play')}</Link>
                <button onClick={() => removeHistory(h.id, h.type, h.season, h.episode)} className="text-white/40 hover:text-white text-sm" title={t('remove')}>✕</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function WatchedPage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  const watched = useStore((s) => s.watched)
  const watchlist = useStore((s) => s.watchlist)
  const history = useStore((s) => s.history)
  const toggleWatched = useStore((s) => s.toggleWatched)
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'all' | 'movie' | 'tv'>('all')

  const meta = useMemo(() => {
    const map = new Map<string, MediaRef>()
    for (const h of [...history, ...watchlist]) map.set(`${h.type}-${h.id}`, { id: h.id, type: h.type, title: h.title, poster: h.poster, year: h.year, rating: h.rating })
    return map
  }, [history, watchlist])

  const items = watched.filter((w) => filter === 'all' || w.type === filter)

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 py-8 fade-in">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-2xl font-bold">{t('nav_watched')} <span className="text-white/35 text-base font-normal">· {items.length}</span></h1>
        <div className="flex gap-2">
          {(['all', 'movie', 'tv'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3.5 py-1.5 text-xs font-medium ${filter === f ? 'bg-accent text-white' : 'bg-white/8 text-white/65 hover:bg-white/15'}`}>
              {f === 'all' ? t('search_all') : f === 'movie' ? t('search_movies') : t('search_tv')}
            </button>
          ))}
        </div>
      </div>
      {items.length === 0 ? (
        <div className="text-white/50 text-sm">{t('watched_empty')}</div>
      ) : (
        <div className="flex flex-wrap gap-4">
          {items.map((w) => {
            const m = meta.get(`${w.type}-${w.id}`)
            const epCount = w.seasons ? Object.values(w.seasons).reduce((n, arr) => n + arr.length, 0) : 0
            const title = m?.title || `#${w.id}`
            const poster = m?.poster || null
            return (
              <div key={`${w.type}-${w.id}`} className="relative w-[calc(50%-8px)] sm:w-[150px] md:w-[168px] group">
                <button onClick={() => navigate(`/title/${w.type}/${w.id}`)} className="block text-left w-full">
                  <div className="aspect-[2/3] rounded-xl overflow-hidden bg-panel border border-edge relative">
                    {poster ? <img src={poster} alt={title} loading="lazy" className="h-full w-full object-cover" /> : null}
                    <span className="absolute top-2 left-2 rounded-md bg-emerald-500/85 px-1.5 py-0.5 text-[10px] font-semibold">✓ {t('watched_badge')}</span>
                    {w.type === 'tv' && epCount > 0 && (
                      <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px]">{epCount} {t('episode')}</span>
                    )}
                  </div>
                  <div className="mt-1.5 text-sm font-medium line-clamp-1">{title}</div>
                  <div className="text-xs text-white/45">{m?.year} · {w.type === 'tv' ? t('search_tv') : t('search_movies')}</div>
                </button>
                <button
                  onClick={() => toggleWatched({ id: w.id, type: w.type, title, poster, year: m?.year || '' })}
                  className="absolute top-2 right-2 rounded-lg bg-black/75 px-2 py-1 text-xs text-white/70 hover:text-white opacity-0 group-hover:opacity-100 transition"
                  title={t('remove')}
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
