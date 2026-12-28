/** Detail.tsx — film/dizi detay sayfasi: ozet, kadro, sezonlar, kaynak durumu. */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getDetail, getSeasonEpisodes, hasTmdbKey, type TmdbDetail, type TmdbEpisode } from '../lib/tmdb'
import { useStore, type MediaRef } from '../lib/store'
import { translate } from '../lib/i18n'
import { Rail } from '../components/MediaCard'
import { REGISTRY, searchStreams, type ProviderResult } from '../sources'

export function DetailPage() {
  const { type: rawType, id } = useParams()
  const type = rawType === 'tv' ? 'tv' : 'movie'
  const mediaId = String(id || '')
  const navigate = useNavigate()
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v)
  const [detail, setDetail] = useState<TmdbDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [season, setSeason] = useState(1)
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([])
  const [epLoading, setEpLoading] = useState(false)
  const [results, setResults] = useState<ProviderResult[] | null>(null)
  const [progressCount, setProgressCount] = useState(0)
  const [checking, setChecking] = useState(false)

  const watchlist = useStore((s) => s.watchlist)
  const toggleWatchlist = useStore((s) => s.toggleWatchlist)
  const watched = useStore((s) => s.watched)
  const toggleWatched = useStore((s) => s.toggleWatched)
  const orderedEnabled = useStore((s) => s.settings.orderedEnabled)
  const history = useStore((s) => s.history)

  useEffect(() => {
    if (!hasTmdbKey()) { setError('no-key'); setLoading(false); return }
    let alive = true
    setLoading(true)
    setError(null)
    setDetail(null)
    setResults(null)
    setEpisodes([])
    getDetail(type, mediaId)
      .then((d) => {
        if (!alive) return
        setDetail(d)
        const first = d.seasons?.find((s) => s.season_number === 1)?.season_number ?? d.seasons?.[0]?.season_number ?? 1
        setSeason(first)
      })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'error') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [type, mediaId, lang])

  useEffect(() => {
    if (type !== 'tv' || !detail) return
    let alive = true
    setEpLoading(true)
    getSeasonEpisodes(mediaId, season)
      .then((eps) => { if (alive) setEpisodes(eps) })
      .catch(() => { if (alive) setEpisodes([]) })
      .finally(() => { if (alive) setEpLoading(false) })
    return () => { alive = false }
  }, [type, mediaId, season, detail])

  const ref: MediaRef | null = useMemo(() => detail ? {
    id: mediaId, type, title: detail.title, poster: detail.poster, year: detail.year, rating: detail.rating,
  } : null, [detail, mediaId, type])

  const inList = ref ? watchlist.some((w) => w.id === ref.id && w.type === ref.type) : false

  const watchedEpisodes = useMemo(() => {
    const w = watched.find((x) => x.id === mediaId && x.type === type)
    return new Set(w?.seasons?.[season] || [])
  }, [watched, mediaId, type, season])

  const checkSources = async () => {
    setChecking(true)
    setResults(null)
    const q = type === 'tv'
      ? { id: mediaId, type: 'tv' as const, season, episode: episodes[0]?.episode_number ?? 1, imdbId: detail?.imdbId }
      : { id: mediaId, type: 'movie' as const, imdbId: detail?.imdbId }
    setProgressCount(0)
    const all = await searchStreams(q, orderedEnabled, () => setProgressCount((n) => n + 1))
    setResults(all)
    setChecking(false)
  }

  if (error === 'no-key') {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">
        <h1 className="text-xl font-bold mb-2">{t('tmdb_missing_title')}</h1>
        <p className="text-white/60 mb-5">{t('tmdb_missing_body')}</p>
        <Link to="/settings" className="btn-primary">{t('go_to_settings')}</Link>
      </div>
    )
  }
  if (loading) return <div className="mx-auto max-w-[1500px] px-6 py-16 text-white/50 text-sm">{t('loading')}</div>
  if (error || !detail) {
    return <div className="mx-auto max-w-[1500px] px-6 py-16 text-white/60">{t('error')}: {error}</div>
  }

  const watchedWhole = type === 'movie' && watched.some((w) => w.id === mediaId && w.type === type)
  const sourceCount = results?.reduce((n, r) => n + r.streams.length, 0) ?? 0
  const availableProviders = results?.filter((r) => r.streams.length > 0) ?? []

  return (
    <div className="fade-in">
      {/* arka plan */}
      <div className="relative -mt-16 h-[420px] max-h-[55vh]">
        {(detail.backdrop || detail.poster) && (
          <img src={detail.backdrop || detail.poster || ''} alt="" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/30" />
      </div>

      <div className="relative mx-auto max-w-[1500px] px-4 sm:px-6 -mt-56 pb-10">
        <div className="flex flex-col md:flex-row gap-6">
          <div className="w-40 sm:w-52 shrink-0 mx-auto md:mx-0">
            {detail.poster && (
              <img src={detail.poster} alt={detail.title} className="w-full rounded-2xl border border-white/10 shadow-2xl shadow-black/60" />
            )}
          </div>
          <div className="flex-1 min-w-0 pt-2 md:pt-24">
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight mb-1">{detail.title}</h1>
            {detail.tagline && <p className="text-white/50 italic mb-3 text-sm">“{detail.tagline}”</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70 mb-4">
              {detail.rating > 0 && <span className="text-gold font-semibold">★ {detail.rating.toFixed(1)}</span>}
              {detail.year && <span>{detail.year}</span>}
              {detail.runtime ? <span>{t('runtime_min', { n: detail.runtime })}</span> : null}
              {detail.numberOfSeasons ? <span>{detail.numberOfSeasons} {t('seasons')}</span> : null}
              <span className="rounded bg-white/12 px-2 py-0.5 text-xs">{type === 'tv' ? t('search_tv') : t('search_movies')}</span>
              {detail.genres?.map((g) => <span key={g} className="text-white/50 text-xs">{g}</span>)}
            </div>
            <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-3xl mb-5">{detail.overview}</p>

            {ref && (
              <div className="flex flex-wrap gap-2.5 mb-5">
                {type === 'movie' ? (
                  <Link to={`/watch/${type}/${mediaId}`} className="btn-primary px-6 py-2.5">▶ {t('watch_now')}</Link>
                ) : (
                  <button
                    onClick={() => navigate(`/watch/tv/${mediaId}?season=${season}&episode=${episodes[0]?.episode_number ?? 1}`)}
                    className="btn-primary px-6 py-2.5"
                  >
                    ▶ {t('watch_now')}
                  </button>
                )}
                <button onClick={() => toggleWatchlist(ref)} className={inList ? 'btn-ghost' : 'btn-ghost'}>
                  {inList ? `✓ ${t('in_list')}` : `+ ${t('add_to_list')}`}
                </button>
                {type === 'movie' && (
                  <button onClick={() => toggleWatched(ref)} className="btn-ghost">
                    {watchedWhole ? `✓ ${t('watched_badge')}` : t('mark_watched')}
                  </button>
                )}
              </div>
            )}

            {/* kaynak durumu */}
            <div className="card-surface p-4 max-w-2xl">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="font-semibold text-sm">{t('sources')}</div>
                <button onClick={checkSources} disabled={checking} className="btn-ghost text-xs py-1.5">
                  {checking ? t('searching_sources') : t('source_checking')}
                </button>
              </div>
              {!results && !checking && (
                <p className="text-xs text-white/45">{REGISTRY.filter((r) => orderedEnabled.includes(r.id)).length} aktif kaynak · {type === 'tv' ? 'dizi' : 'film'}</p>
              )}
              {checking && <div className="text-xs text-white/50">{progressCount} / {REGISTRY.filter((r) => orderedEnabled.includes(r.id)).length} kaynak tarandı…</div>}
              {results && (
                <div className="text-xs">
                  {sourceCount === 0 ? (
                    <p className="text-white/55">{t('no_sources_hint')}</p>
                  ) : (
                    <>
                      <p className="text-emerald-400 font-medium mb-2">{t('source_count', { n: sourceCount })}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {availableProviders.map((r) => (
                          <span key={r.provider.id} className="rounded-md bg-emerald-500/15 text-emerald-300 px-2 py-0.5">
                            {r.provider.name} · {r.streams.length}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                  <details className="mt-3 text-white/45">
                    <summary className="cursor-pointer">Kaynak dökümü ({results.length})</summary>
                    <div className="mt-1.5 grid grid-cols-2 gap-1">
                      {results.map((r) => (
                        <span key={r.provider.id} className={r.streams.length ? 'text-emerald-400/80' : 'text-white/35'}>
                          {r.provider.name}: {r.streams.length ? `${r.streams.length} akış` : r.error ? `hata` : 'yok'}
                        </span>
                      ))}
                    </div>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* dizi bolumleri */}
        {type === 'tv' && detail.seasons && detail.seasons.length > 0 && (
          <section className="mt-10">
            <div className="flex items-center gap-3 mb-4 flex-wrap">
              <h2 className="text-xl font-bold">{t('seasons')}</h2>
              <select
                value={season}
                onChange={(e) => setSeason(Number(e.target.value))}
                className="input w-auto py-1.5 text-sm"
              >
                {detail.seasons.map((s) => (
                  <option key={s.season_number} value={s.season_number}>
                    {s.name} ({s.episode_count})
                  </option>
                ))}
              </select>
            </div>
            {epLoading ? (
              <div className="text-white/45 text-sm">{t('loading')}</div>
            ) : episodes.length === 0 ? (
              <div className="text-white/45 text-sm">{t('no_episodes')}</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {episodes.map((ep) => {
                  const isWatched = watchedEpisodes.has(ep.episode_number)
                  const prog = history.find((h) => h.id === mediaId && h.type === 'tv' && h.season === season && h.episode === ep.episode_number)
                  const pct = prog && prog.duration > 0 ? Math.min(100, (prog.progress / prog.duration) * 100) : 0
                  return (
                    <div key={ep.episode_number} className="card-surface overflow-hidden flex flex-col">
                      <div className="relative aspect-video bg-black/50">
                        {ep.still ? (
                          <img src={ep.still} alt="" loading="lazy" className="h-full w-full object-cover opacity-90" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-white/25 text-xs">{t('episode_n', { n: ep.episode_number })}</div>
                        )}
                        <button
                          onClick={() => navigate(`/watch/tv/${mediaId}?season=${season}&episode=${ep.episode_number}`)}
                          className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 hover:opacity-100 transition"
                          aria-label={t('play')}
                        >
                          <span className="rounded-full bg-accent h-12 w-12 flex items-center justify-center text-xl">▶</span>
                        </button>
                        {pct > 0 && pct < 98 && (
                          <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="font-semibold text-sm">{ep.episode_number}. {ep.name}</div>
                          <button
                            onClick={() => ref && toggleWatched(ref, season, ep.episode_number)}
                            className={`shrink-0 text-[11px] rounded-md px-1.5 py-0.5 border ${isWatched ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'border-edge text-white/50 hover:text-white'}`}
                            title={t('mark_watched')}
                          >
                            {isWatched ? '✓' : '+'}
                          </button>
                        </div>
                        <p className="text-xs text-white/50 line-clamp-2">{ep.overview || ep.air_date}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {detail.cast.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xl font-bold mb-3">{t('cast')}</h2>
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
              {detail.cast.map((c) => (
                <div key={c.id} className="w-28 shrink-0 text-center">
                  <div className="w-24 h-24 mx-auto rounded-full overflow-hidden bg-panel border border-edge mb-1.5">
                    {c.profile ? <img src={c.profile} alt={c.name} loading="lazy" className="h-full w-full object-cover" /> : null}
                  </div>
                  <div className="text-xs font-medium leading-tight">{c.name}</div>
                  <div className="text-[11px] text-white/45 leading-tight">{c.character}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="mt-4">
          <Rail title={t('similar')} items={detail.similar.length ? detail.similar : detail.recommendations || []} />
        </div>
      </div>
    </div>
  )
}
