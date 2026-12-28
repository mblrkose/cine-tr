/** Watch.tsx — izleme sayfasi: kaynak taramasi, oynatici, altyazi motoru. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getDetail, hasTmdbKey, type TmdbDetail } from '../lib/tmdb'
import { useStore, type MediaRef } from '../lib/store'
import { translate } from '../lib/i18n'
import { Player } from '../components/Player'
import {
  REGISTRY, searchStreams, type ProviderResult, type SourceStream,
} from '../sources'
import {
  fetchOpenSubtitles, mergeSubtitles, type SubtitleCandidate,
} from '../lib/subtitle'

export function WatchPage() {
  const { type: rawType, id } = useParams()
  const type = rawType === 'tv' ? 'tv' : 'movie'
  const mediaId = String(id || '')
  const [params] = useSearchParams()
  const season = Number(params.get('season') || 1)
  const episode = Number(params.get('episode') || 1)
  const navigate = useNavigate()

  const lang = useStore((s) => s.settings.lang)
  const isLocalhost = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  const workerConfigured = useStore((s) => !!s.settings.proxyUrl.trim())
  const subtitleLang = useStore((s) => s.settings.subtitleLang)
  const orderedEnabled = useStore((s) => s.settings.orderedEnabled)
  const setHistory = useStore((s) => s.setHistory)
  const getProgress = useStore((s) => s.getProgress)
  const toggleWatched = useStore((s) => s.toggleWatched)
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v)

  const [detail, setDetail] = useState<TmdbDetail | null>(null)
  const [results, setResults] = useState<ProviderResult[] | null>(null)
  const [scanning, setScanning] = useState(true)
  const [active, setActive] = useState<SourceStream | null>(null)
  const [triedUrls, setTriedUrls] = useState<Set<string>>(new Set())
  const [subs, setSubs] = useState<SubtitleCandidate[]>([])
  const [subsLoading, setSubsLoading] = useState(false)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [showSources, setShowSources] = useState(false)
  const scanId = useRef(0)

  const ref: MediaRef | null = useMemo(() => detail ? {
    id: mediaId, type, title: detail.title, poster: detail.poster, year: detail.year, rating: detail.rating,
  } : null, [detail, mediaId, type])

  const episodeTitle = useMemo(() => {
    if (type !== 'tv' || !detail?.seasons) return detail?.title || ''
    return `${detail.title} S${season}E${episode}`
  }, [detail, type, season, episode])

  const startAt = useMemo(() => {
    const h = getProgress(mediaId, type, type === 'tv' ? season : undefined, type === 'tv' ? episode : undefined)
    return h?.progress || 0
  }, [getProgress, mediaId, type, season, episode])

  // detay yukle
  useEffect(() => {
    if (!hasTmdbKey()) { setFatalError('no-key'); return }
    let alive = true
    getDetail(type, mediaId).then((d) => { if (alive) setDetail(d) }).catch(() => undefined)
    return () => { alive = false }
  }, [type, mediaId, lang])

  // kaynaklari tara
  const scan = useCallback(async () => {
    const myScan = ++scanId.current
    setScanning(true)
    setResults(null)
    setActive(null)
    setTriedUrls(new Set())
    setFatalError(null)
    const q = type === 'tv'
      ? { id: mediaId, type: 'tv' as const, season, episode, imdbId: detail?.imdbId }
      : { id: mediaId, type: 'movie' as const, imdbId: detail?.imdbId }
    const all = await searchStreams(q, orderedEnabled, (r) => {
      if (myScan === scanId.current) {
        setResults((prev) => {
          const map = new Map((prev || []).map((x) => [x.provider.id, x]))
          map.set(r.provider.id, r)
          return [...map.values()]
        })
      }
    })
    if (myScan !== scanId.current) return
    setResults(all)
    setScanning(false)
    const best = pickBest(all)
    if (best) setActive(best)
  }, [mediaId, type, season, episode, detail?.imdbId, orderedEnabled])

  useEffect(() => {
    // detay (imdbId) gelince tekrar tara; baslangicta da tara
    void scan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId, type, season, episode, detail?.imdbId])

  // altyazilari hazirla (aktif kaynak + harici)
  useEffect(() => {
    if (!active) { setSubs([]); return }
    let alive = true
    setSubsLoading(true)
    const imdb = detail?.imdbId
    const ext = imdb
      ? fetchOpenSubtitles(imdb, type, season, episode)
      : Promise.resolve([])
    ext.then((external) => {
      if (!alive) return
      setSubs(mergeSubtitles(active.subtitles, external, subtitleLang))
    }).finally(() => { if (alive) setSubsLoading(false) })
    return () => { alive = false }
  }, [active, detail?.imdbId, type, season, episode, subtitleLang])

  const onProgress = useCallback((current: number, duration: number) => {
    if (!detail) return
    setHistory({
      id: mediaId, type, title: detail.title, poster: detail.poster, year: detail.year, rating: detail.rating,
      season: type === 'tv' ? season : undefined,
      episode: type === 'tv' ? episode : undefined,
      provider: active?.provider,
      progress: current, duration,
      episodeTitle: type === 'tv' ? `${detail.title} S${season}E${episode}` : detail.title,
    })
  }, [detail, mediaId, type, season, episode, active?.provider, setHistory])

  const tryNext = useCallback(() => {
    if (!results) return
    const nextSet = new Set(triedUrls)
    if (active) nextSet.add(active.url)
    setTriedUrls(nextSet)
    const next = pickBest(results, nextSet)
    if (next) { setActive(next); setFatalError(null) }
    else setFatalError(t('no_sources'))
  }, [results, active, triedUrls, t])

  const onPlayerError = useCallback((msg: string) => {
    tryNext()
    void msg
  }, [tryNext])

  const streams: SourceStream[] = useMemo(
    () => (results || []).flatMap((r) => r.streams),
    [results],
  )

  const onEnded = useCallback(() => {
    if (ref && type === 'tv') {
      toggleWatched(ref, season, episode)
      navigate(`/watch/tv/${mediaId}?season=${season}&episode=${episode + 1}`)
    } else if (ref) {
      toggleWatched(ref)
    }
  }, [ref, type, season, episode, mediaId, navigate, toggleWatched])

  if (fatalError === 'no-key') {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">
        <h1 className="text-xl font-bold mb-2">{t('tmdb_missing_title')}</h1>
        <p className="text-white/60 mb-5">{t('tmdb_missing_body')}</p>
        <Link to="/settings" className="btn-primary">{t('go_to_settings')}</Link>
      </div>
    )
  }

  const totalStreams = streams.length
  const activeProviderName = active?.providerName || active?.name || ''
  const ep = detail?.seasons?.flatMap((s) => s.season_number === season ? [s] : [])[0]

  return (
    <div className="mx-auto max-w-[1500px] px-3 sm:px-6 py-4 fade-in">
      <div className="flex items-center gap-3 mb-3">
        <button onClick={() => navigate(-1)} className="text-sm text-white/60 hover:text-white">← {t('back')}</button>
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold truncate">{episodeTitle || '…'}</h1>
          {ep && <div className="text-[11px] text-white/40">{ep.name}</div>}
        </div>
        {ref && (
          <button
            onClick={() => toggleWatched(ref, type === 'tv' ? season : undefined, type === 'tv' ? episode : undefined)}
            className="ml-auto btn-ghost text-xs py-1.5"
          >
            ✓ {t('mark_watched')}
          </button>
        )}
      </div>

      {/* Production'da (localhost degil) ve Worker ayarli degilse: oynatma icin proxy uyarisi */}
      {!isLocalhost && !workerConfigured && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
          <span>
            Akislari oynatmak icin kucuk bir CORS proxy Worker'i gerekiyor (ucretsiz Cloudflare).
            Ayarlar → “Kendi proxy Worker adresi” alanina URL'yi yapistir; nasil kurulacagi worker/README.md icinde.
          </span>
          <Link to="/settings" className="btn-ghost text-[11px] py-1 px-2 shrink-0">{t('nav_settings')}</Link>
        </div>
      )}

      {/* Oynatici alani */}
      {active ? (
        <Player
          key={`${active.provider}-${active.url}`}
          stream={active}
          subtitles={subs}
          subtitleLang={subtitleLang}
          title={episodeTitle}
          poster={detail?.backdrop || null}
          startAt={startAt}
          onProgress={onProgress}
          onEnded={onEnded}
          onError={onPlayerError}
        />
      ) : (
        <div className="rounded-2xl bg-black border border-edge aspect-video flex flex-col items-center justify-center gap-3 text-center px-6">
          {scanning ? (
            <>
              <div className="h-1.5 w-56 rounded bg-white/10 overflow-hidden"><div className="h-full w-1/2 bg-accent animate-pulse" /></div>
              <div className="text-sm text-white/60">{t('searching_sources')}</div>
              {results && results.length > 0 && (
                <div className="text-xs text-white/35">{results.length} / {REGISTRY.filter((r) => orderedEnabled.includes(r.id)).length}</div>
              )}
            </>
          ) : fatalError ? (
            <>
              <div className="text-4xl">🎬</div>
              <div className="text-sm text-white/70 max-w-md">{fatalError}</div>
              <div className="flex gap-2">
                <button onClick={() => void scan()} className="btn-primary text-xs">{t('retry')}</button>
                <Link to={`/title/${type}/${mediaId}`} className="btn-ghost text-xs">{t('back')}</Link>
              </div>
            </>
          ) : (
            <>
              <div className="text-4xl">🔍</div>
              <div className="text-base font-semibold">{t('no_sources')}</div>
              <div className="text-xs text-white/50 max-w-md">{t('no_sources_hint')}</div>
              <div className="flex gap-2">
                <button onClick={() => void scan()} className="btn-primary text-xs">{t('retry')}</button>
                <Link to="/settings" className="btn-ghost text-xs">{t('nav_settings')}</Link>
              </div>
            </>
          )}
        </div>
      )}

      {/* kaynak secici + durum */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="card-surface p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm font-bold">{t('sources')} {totalStreams > 0 && <span className="text-white/40 font-normal">· {totalStreams}</span>}</h2>
            <div className="flex gap-2">
              <button onClick={() => setShowSources((x) => !x)} className="btn-ghost text-xs py-1.5">
                {showSources ? t('close') : t('all_sources_title')}
              </button>
              {!scanning && <button onClick={() => void scan()} className="btn-ghost text-xs py-1.5">{t('retry')}</button>}
            </div>
          </div>

          {/* aktif kaynak */}
          {active && (
            <div className="rounded-xl bg-accent/10 border border-accent/30 p-3 mb-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-accent truncate">{active.name} · {active.quality}</div>
                  <div className="text-white/50 truncate">{active.title}</div>
                </div>
                <span className="shrink-0 rounded bg-accent/20 px-2 py-0.5 text-accent">{active.type.toUpperCase()}</span>
              </div>
            </div>
          )}

          {showSources || totalStreams === 0 ? (
            <div className="space-y-3">
              {scanning && (
                <div className="text-xs text-white/50">{t('searching_sources')}…</div>
              )}
              {(results && results.length > 0 ? [...results].sort((a, b) => b.streams.length - a.streams.length) : []).map((r) => (
                <div key={r.provider.id}>
                  <div className="flex items-center gap-2 text-xs text-white/55 mb-1">
                    <span className={r.streams.length ? 'text-emerald-400' : 'text-white/40'}>{r.streams.length ? '●' : '○'}</span>
                    <span className="font-semibold">{r.provider.name}</span>
                    <span className="text-white/30">{r.streams.length ? `${r.streams.length} akış` : r.error ? `hata: ${r.error}` : 'akış yok'} · {r.ms}ms</span>
                  </div>
                  {r.streams.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 ml-5">
                      {r.streams.map((s) => (
                        <button
                          key={`${s.provider}-${s.url}`}
                          onClick={() => { setActive(s); setTriedUrls((p) => new Set(p).add(s.url)); setFatalError(null) }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] border transition ${active?.url === s.url ? 'border-accent bg-accent/20 text-accent' : triedUrls.has(s.url) ? 'border-edge text-white/30 line-through' : 'border-edge text-white/70 hover:border-white/40'}`}
                          title={s.title}
                        >
                          {s.quality} · {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {results && results.length === 0 && !scanning && (
                <div className="text-xs text-white/50">{t('no_sources_hint')}</div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {streams.slice(0, 30).map((s) => (
                <button
                  key={`${s.provider}-${s.url}`}
                  onClick={() => setActive(s)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] border transition ${active?.url === s.url ? 'border-accent bg-accent/20 text-accent' : triedUrls.has(s.url) ? 'border-edge text-white/30 line-through' : 'border-edge text-white/70 hover:border-white/40'}`}
                  title={s.title}
                >
                  {s.providerName} · {s.quality}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* yan panel: altyazilar + bolumler */}
        <div className="space-y-4">
          <div className="card-surface p-4">
            <h2 className="text-sm font-bold mb-2">{t('subtitles')}</h2>
            {subsLoading ? (
              <div className="text-xs text-white/45">{t('subtitle_searching')}</div>
            ) : subs.length === 0 ? (
              <div className="text-xs text-white/45">{t('subtitle_none')}</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {subs.slice(0, 12).map((c) => (
                  <span key={c.id} className="rounded-md bg-white/8 px-2 py-1 text-[11px] text-white/70" title={c.label}>
                    {c.lang.toUpperCase()} <span className="text-white/35">{c.origin === 'source' ? t('subtitle_source') : t('subtitle_external')}</span>
                  </span>
                ))}
              </div>
            )}
            <p className="text-[11px] text-white/35 mt-2">Altyazi secimi oynatici uzerindeki CC menusunden yapilir.</p>
          </div>

          {type === 'tv' && detail?.seasons && (
            <div className="card-surface p-4">
              <h2 className="text-sm font-bold mb-2">{t('episode_list')}</h2>
              <div className="flex flex-wrap gap-1.5 max-h-64 overflow-auto">
                {Array.from({ length: Math.max(0, detail.seasons.find((s) => s.season_number === season)?.episode_count || 0) }, (_, i) => i + 1).map((n) => (
                  <Link
                    key={n}
                    to={`/watch/tv/${mediaId}?season=${season}&episode=${n}`}
                    className={`h-8 min-w-8 px-2 rounded-lg text-xs flex items-center justify-center border ${n === episode ? 'border-accent bg-accent/20 text-accent' : 'border-edge text-white/65 hover:border-white/40'}`}
                  >
                    {n}
                  </Link>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                {episode > 1 && (
                  <Link to={`/watch/tv/${mediaId}?season=${season}&episode=${episode - 1}`} className="btn-ghost text-xs py-1.5 flex-1">{t('prev_episode')}</Link>
                )}
                <Link to={`/watch/tv/${mediaId}?season=${season}&episode=${episode + 1}`} className="btn-ghost text-xs py-1.5 flex-1">{t('next_episode')}</Link>
              </div>
            </div>
          )}

          <div className="text-[11px] text-white/35 px-1">
            {activeProviderName && <>{t('source')}: {activeProviderName} · </>}
            {detail?.title}
          </div>
        </div>
      </div>
    </div>
  )
}

function streamRank(s: SourceStream): number {
  const q = parseInt(s.quality, 10)
  return (isFinite(q) ? q : 0) * 10 + (s.type === 'hls' ? 5 : 0)
}

function pickBest(results: ProviderResult[], skip?: Set<string>): SourceStream | null {
  // results sirasi = kaynak oncelik sirasi (kullanici sonradan actigi kaynak one gelir).
  // Once en oncelikli kaynagin icindeki en iyi kaliteyi al; o yoksa sonrakine gec.
  for (const r of results) {
    const list = r.streams.filter((s) => !skip?.has(s.url))
    if (!list.length) continue
    list.sort((a, b) => streamRank(b) - streamRank(a))
    return list[0]
  }
  return null
}
