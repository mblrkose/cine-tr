/** Search.tsx — TMDB arama + son aramalar + sayfalama. */
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { searchByType, searchMulti, hasTmdbKey, type TmdbItem } from '../lib/tmdb'
import { useStore } from '../lib/store'
import { translate } from '../lib/i18n'
import { MediaCard } from '../components/MediaCard'

type Tab = 'multi' | 'movie' | 'tv'

export function SearchPage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [input, setInput] = useState(query)
  const [tab, setTab] = useState<Tab>('multi')
  const [items, setItems] = useState<TmdbItem[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchHistory = useStore((s) => s.searchHistory)
  const addSearch = useStore((s) => s.addSearch)
  const clearSearchHistory = useStore((s) => s.clearSearchHistory)
  const reqId = useRef(0)

  useEffect(() => { setInput(query) }, [query])

  // debounce: yazmayi birakinca URL'e yaz
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = input.trim()
      if (q !== query) {
        setParams(q ? { q } : {}, { replace: true })
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [input, query, setParams])

  useEffect(() => {
    if (!query.trim() || !hasTmdbKey()) { setItems([]); setTotalPages(0); return }
    const id = ++reqId.current
    setLoading(true)
    setError(null)
    setPage(1)
    const fn = tab === 'multi' ? searchMulti(query, 1) : searchByType(query, tab, 1)
    fn.then((r) => {
      if (id !== reqId.current) return
      setItems(r.items)
      setTotalPages(r.totalPages)
      addSearch(query)
    }).catch((e) => { if (id === reqId.current) setError(e instanceof Error ? e.message : 'error') })
      .finally(() => { if (id === reqId.current) setLoading(false) })
  }, [query, tab, addSearch])

  const loadMore = async () => {
    if (loading || page >= totalPages) return
    const next = page + 1
    const id = reqId.current
    setLoading(true)
    try {
      const r = tab === 'multi' ? await searchMulti(query, next) : await searchByType(query, tab, next)
      if (id !== reqId.current) return
      setItems((prev) => {
        const seen = new Set(prev.map((x) => `${x.media_type}-${x.id}`))
        return [...prev, ...r.items.filter((x) => !seen.has(`${x.media_type}-${x.id}`))]
      })
      setPage(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 sm:px-6 py-8 fade-in">
      <div className="relative max-w-3xl mx-auto">
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('search_placeholder')}
          className="input text-base py-3.5 pr-12 rounded-2xl"
          aria-label={t('search_placeholder')}
        />
        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40">⌕</span>
      </div>

      <div className="flex justify-center gap-2 mt-5">
        {(['multi', 'movie', 'tv'] as Tab[]).map((tb) => (
          <button
            key={tb}
            onClick={() => setTab(tb)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${tab === tb ? 'bg-accent text-white' : 'bg-white/8 text-white/65 hover:bg-white/15'}`}
          >
            {tb === 'multi' ? t('search_all') : tb === 'movie' ? t('search_movies') : t('search_tv')}
          </button>
        ))}
      </div>

      {!query.trim() && (
        <div className="mt-10 max-w-3xl mx-auto text-center">
          <p className="text-white/50 text-sm mb-6">{t('search_type_to_start')}</p>
          {searchHistory.length > 0 && (
            <div>
              <div className="flex items-center justify-center gap-3 mb-3 text-xs text-white/45">
                <span>{t('search_recent')}</span>
                <button onClick={clearSearchHistory} className="text-accent hover:underline">{t('search_clear')}</button>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {searchHistory.map((h) => (
                  <button key={h} onClick={() => setInput(h)} className="rounded-full bg-white/8 px-3 py-1.5 text-sm hover:bg-white/15">
                    {h}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {query.trim() && !hasTmdbKey() && (
        <p className="mt-12 text-center text-white/55 text-sm">{t('tmdb_missing_body')}</p>
      )}

      {query.trim() && hasTmdbKey() && (
        <>
          <div className="mt-8 mb-4 text-sm text-white/50">
            {loading && items.length === 0 ? t('loading') : `${items.length} ${t('search_results_for')} “${query}”`}
          </div>
          {error && <div className="text-rose-400 text-sm">{error}</div>}
          {!loading && items.length === 0 && !error && (
            <div className="text-white/55 text-sm">{t('search_no_results')}</div>
          )}
          <div className="flex flex-wrap gap-4 sm:gap-5">
            {items.map((it) => (
              <div key={`${it.media_type}-${it.id}`} className="w-[calc(50%-8px)] sm:w-[150px] md:w-[168px]">
                <MediaCard item={it} />
              </div>
            ))}
          </div>
          {page < totalPages && (
            <div className="mt-8 text-center">
              <button onClick={loadMore} disabled={loading} className="btn-ghost px-6" style={{ width: 'auto' }}>
                {loading ? t('loading') : t('search_load_more')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
