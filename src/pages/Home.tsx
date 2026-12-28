/** Home.tsx — ana sayfa: hero + raflar. */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getHome, hasTmdbKey, type HomeData, type TmdbItem } from '../lib/tmdb'
import { useStore } from '../lib/store'
import { translate } from '../lib/i18n'
import { Rail, MediaCard } from '../components/MediaCard'

export function HomePage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  const [data, setData] = useState<HomeData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const history = useStore((s) => s.history)

  useEffect(() => {
    if (!hasTmdbKey()) {
      setLoading(false)
      setError('no-key')
      return
    }
    let alive = true
    setLoading(true)
    getHome()
      .then((d) => { if (alive) { setData(d); setError(null) } })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'error') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [lang])

  const continueItems = useMemo(() => {
    const seen = new Set<string>()
    const out: { item: TmdbItem; pct: number }[] = []
    for (const h of history) {
      const key = `${h.type}-${h.id}`
      if (seen.has(key)) continue
      seen.add(key)
      const pct = h.duration > 0 ? (h.progress / h.duration) * 100 : 0
      if (pct < 2 || pct > 97) continue
      out.push({
        item: {
          id: Number(h.id), media_type: h.type, title: h.title, overview: '', poster: h.poster,
          backdrop: null, year: h.year, rating: h.rating ?? 0,
        },
        pct,
      })
      if (out.length >= 12) break
    }
    return out
  }, [history])

  if (error === 'no-key') {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center fade-in">
        <div className="text-5xl mb-4">🔑</div>
        <h1 className="text-2xl font-bold mb-2">{t('tmdb_missing_title')}</h1>
        <p className="text-white/60 mb-6">{t('tmdb_missing_body')}</p>
        <Link to="/settings" className="btn-primary">{t('go_to_settings')}</Link>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">
        <h1 className="text-xl font-bold mb-2">{t('error')}</h1>
        <p className="text-white/60 text-sm break-words">{error}</p>
      </div>
    )
  }

  if (loading || !data) {
    return <div className="mx-auto max-w-[1500px] px-6 py-16 text-white/50 text-sm">{t('loading')}</div>
  }

  const hero = data.trending[0]
  return (
    <div className="fade-in">
      {hero && <Hero item={hero} />}

      <div className="mx-auto max-w-[1500px] pt-2">
        {continueItems.length > 0 && (
          <section className="mb-9">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight mb-3 px-4 sm:px-6">{t('continue_watching')}</h2>
            <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 sm:px-6 pb-1">
              {continueItems.map(({ item, pct }) => (
                <MediaCard key={`c-${item.media_type}-${item.id}`} item={item} progressPct={pct} />
              ))}
            </div>
          </section>
        )}
        <Rail title={t('trending')} items={data.trending.filter((x) => x.media_type === 'movie')} />
        <Rail title={t('popular_movies')} items={data.popularMovies} />
        <Rail title={t('trending_tv')} items={data.trendingTv} />
        <Rail title={t('popular_tv')} items={data.popularTv} />
        <Rail title={t('top_rated')} items={data.topRated} />
        <Rail title={t('upcoming')} items={data.upcoming} />
      </div>
    </div>
  )
}

function Hero({ item }: { item: TmdbItem }) {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  return (
    <section className="relative h-[62vh] min-h-[380px] max-h-[620px] -mt-16">
      {item.backdrop && (
        <img src={item.backdrop} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/70 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-ink/40" />
      <div className="relative h-full mx-auto max-w-[1500px] px-4 sm:px-6 flex items-end pb-10">
        <div className="max-w-2xl">
          <div className="text-[11px] uppercase tracking-[0.2em] text-accent font-bold mb-2">{t('trending')}</div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight mb-3">{item.title}</h1>
          <div className="flex items-center gap-3 text-sm text-white/70 mb-3">
            <span className="text-gold font-semibold">★ {item.rating.toFixed(1)}</span>
            <span>{item.year}</span>
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px]">{item.media_type === 'tv' ? t('search_tv') : t('search_movies')}</span>
          </div>
          <p className="text-sm text-white/70 line-clamp-3 mb-5">{item.overview}</p>
          <Link to={`/title/${item.media_type}/${item.id}`} className="btn-primary px-6 py-2.5 text-base">▶ {t('watch_now')}</Link>
        </div>
      </div>
    </section>
  )
}
