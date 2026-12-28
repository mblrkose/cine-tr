/**
 * tmdb.ts — TMDB v3 katalog istemcisi (CORS destekli, dogrudan tarayicidan).
 * Anahtar ayarlardan gelir; yoksa anahtar kelime ile Cinemeta yedegine dusulur.
 */
import type { Lang } from './i18n'

export const TMDB_BASE = 'https://api.themoviedb.org/3'
export const IMG = 'https://image.tmdb.org/t/p'

export interface TmdbItem {
  id: number
  media_type: 'movie' | 'tv'
  title: string
  originalTitle?: string
  overview: string
  poster: string | null
  backdrop: string | null
  year: string
  rating: number
  genres?: string[]
}

export interface TmdbCast {
  id: number
  name: string
  character: string
  profile: string | null
}

export interface TmdbSeasonInfo {
  season_number: number
  name: string
  episode_count: number
  air_date?: string
  poster?: string | null
}

export interface TmdbEpisode {
  episode_number: number
  name: string
  overview: string
  still: string | null
  air_date?: string
  runtime?: number | null
}

export interface TmdbDetail extends TmdbItem {
  tagline?: string
  runtime?: number
  releaseDate?: string
  status?: string
  originalLanguage?: string
  cast: TmdbCast[]
  seasons?: TmdbSeasonInfo[]
  similar: TmdbItem[]
  imdbId?: string
  numberOfSeasons?: number
  numberOfEpisodes?: number
  recommendations?: TmdbItem[]
  logo?: string | null
}

export class TmdbError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/**
 * Varsayilan TMDB anahtari: anthology deposunun herkese acik config.json
 * dosyasindaki anahtar. Kullanici Ayarlar'dan kendi anahtarini girerse o kullanilir.
 */
const DEFAULT_TMDB_KEY = '500330721680edb6d5f7f12ba7cd9023'

function apiKey(): string {
  const own = (localStorage.getItem('cinetr:tmdb_key') || '').trim()
  return own || DEFAULT_TMDB_KEY
}

export function hasTmdbKey(): boolean {
  return apiKey().length > 20
}

async function request<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const key = apiKey()
  if (!key) throw new TmdbError('no-tmdb-key', 0)
  const q = new URLSearchParams({ api_key: key, language: langParam() })
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v))
  }
  const res = await fetch(`${TMDB_BASE}${path}?${q.toString()}`)
  if (!res.ok) throw new TmdbError(`TMDB HTTP ${res.status}`, res.status)
  return (await res.json()) as T
}

let currentLang: Lang = (localStorage.getItem('cinetr:lang') as Lang) || 'tr'

export function setTmdbLang(l: Lang): void {
  currentLang = l
}

function langParam(): string {
  return currentLang === 'tr' ? 'tr-TR' : 'en-US'
}

function img(path: string | null | undefined, size: string): string | null {
  return path ? `${IMG}/${size}${path}` : null
}

function mapItem(raw: Record<string, unknown>, mediaType?: 'movie' | 'tv'): TmdbItem {
  const type = (raw.media_type as 'movie' | 'tv' | undefined) || mediaType || (raw.title ? 'movie' : 'tv')
  const title = String(raw.title ?? raw.name ?? '')
  const date = String(raw.release_date ?? raw.first_air_date ?? '')
  return {
    id: Number(raw.id),
    media_type: type === 'tv' ? 'tv' : 'movie',
    title,
    originalTitle: String(raw.original_title ?? raw.original_name ?? '') || undefined,
    overview: String(raw.overview ?? ''),
    poster: img(raw.poster_path as string | null, 'w500'),
    backdrop: img(raw.backdrop_path as string | null, 'w1280'),
    year: date.slice(0, 4),
    rating: Math.round(Number(raw.vote_average ?? 0) * 10) / 10,
  }
}

// ---------------------------------------------------------------------------
// Ana sayfa raflari
// ---------------------------------------------------------------------------

export interface HomeData {
  trending: TmdbItem[]
  popularMovies: TmdbItem[]
  popularTv: TmdbItem[]
  topRated: TmdbItem[]
  upcoming: TmdbItem[]
  trendingTv: TmdbItem[]
}

export async function getHome(): Promise<HomeData> {
  if (!hasTmdbKey()) throw new TmdbError('no-tmdb-key', 0)
  const [trending, popularMovies, popularTv, topRated, upcoming, trendingTv] = await Promise.all([
    request<{ results: Record<string, unknown>[] }>('/trending/all/week'),
    request<{ results: Record<string, unknown>[] }>('/movie/popular'),
    request<{ results: Record<string, unknown>[] }>('/tv/popular'),
    request<{ results: Record<string, unknown>[] }>('/movie/top_rated'),
    request<{ results: Record<string, unknown>[] }>('/movie/upcoming'),
    request<{ results: Record<string, unknown>[] }>('/trending/tv/week'),
  ])
  const clean = (list: Record<string, unknown>[], t?: 'movie' | 'tv') =>
    list.filter((x) => x.media_type !== 'person' && x.adult !== true).map((x) => mapItem(x, t))
  return {
    trending: clean(trending.results),
    popularMovies: clean(popularMovies.results, 'movie'),
    popularTv: clean(popularTv.results, 'tv'),
    topRated: clean(topRated.results, 'movie'),
    upcoming: clean(upcoming.results, 'movie'),
    trendingTv: clean(trendingTv.results, 'tv'),
  }
}

// ---------------------------------------------------------------------------
// Arama
// ---------------------------------------------------------------------------

export async function searchMulti(query: string, page = 1): Promise<{ items: TmdbItem[]; totalPages: number }> {
  if (!query.trim()) return { items: [], totalPages: 0 }
  const data = await request<{ results: Record<string, unknown>[]; total_pages: number }>('/search/multi', {
    query,
    page,
    include_adult: 'false',
  })
  const items = data.results.filter((x) => x.media_type !== 'person').map((x) => mapItem(x))
  return { items, totalPages: Math.min(data.total_pages, 20) }
}

export async function searchByType(query: string, type: 'movie' | 'tv', page = 1): Promise<{ items: TmdbItem[]; totalPages: number }> {
  if (!query.trim()) return { items: [], totalPages: 0 }
  const data = await request<{ results: Record<string, unknown>[]; total_pages: number }>(`/search/${type}`, {
    query,
    page,
    include_adult: 'false',
  })
  return { items: data.results.map((x) => mapItem(x, type)), totalPages: Math.min(data.total_pages, 20) }
}

// ---------------------------------------------------------------------------
// Detay
// ---------------------------------------------------------------------------

export async function getDetail(type: 'movie' | 'tv', id: string | number): Promise<TmdbDetail> {
  const data = await request<Record<string, unknown>>(`/${type}/${id}`, {
    append_to_response: 'credits,similar,recommendations,images,external_ids',
  })
  const credits = (data.credits as { cast?: Record<string, unknown>[] } | undefined)?.cast || []
  const similarRaw = ((data.similar as { results?: Record<string, unknown>[] } | undefined)?.results || [])
  const recRaw = ((data.recommendations as { results?: Record<string, unknown>[] } | undefined)?.results || [])
  const genres = ((data.genres as { name: string }[] | undefined) || []).map((g) => g.name)
  const seasons = ((data.seasons as Record<string, unknown>[] | undefined) || []).map((s) => ({
    season_number: Number(s.season_number),
    name: String(s.name ?? `Sezon ${s.season_number}`),
    episode_count: Number(s.episode_count ?? 0),
    air_date: String(s.air_date ?? '') || undefined,
    poster: img(s.poster_path as string | null, 'w342'),
  }))
  const ext = (data.external_ids as { imdb_id?: string } | undefined)?.imdb_id
  const base = mapItem(data, type)
  return {
    ...base,
    genres,
    tagline: String(data.tagline ?? '') || undefined,
    runtime: data.runtime ? Number(data.runtime) : undefined,
    releaseDate: String(data.release_date ?? data.first_air_date ?? '') || undefined,
    status: String(data.status ?? '') || undefined,
    originalLanguage: String(data.original_language ?? '') || undefined,
    cast: credits.slice(0, 12).map((c) => ({
      id: Number(c.id),
      name: String(c.name ?? ''),
      character: String(c.character ?? ''),
      profile: img(c.profile_path as string | null, 'w185'),
    })),
    seasons: type === 'tv' ? seasons.filter((s) => s.season_number > 0 || seasons.length === 1) : undefined,
    similar: similarRaw.slice(0, 14).map((x) => mapItem(x, type)),
    recommendations: recRaw.slice(0, 14).map((x) => mapItem(x, type)),
    imdbId: ext || undefined,
    numberOfSeasons: data.number_of_seasons ? Number(data.number_of_seasons) : undefined,
    numberOfEpisodes: data.number_of_episodes ? Number(data.number_of_episodes) : undefined,
  }
}

export async function getSeasonEpisodes(tvId: string | number, season: number): Promise<TmdbEpisode[]> {
  const data = await request<{ episodes?: Record<string, unknown>[] }>(`/tv/${tvId}/season/${season}`)
  return (data.episodes || []).map((e) => ({
    episode_number: Number(e.episode_number),
    name: String(e.name ?? ''),
    overview: String(e.overview ?? ''),
    still: img(e.still_path as string | null, 'w300'),
    air_date: String(e.air_date ?? '') || undefined,
    runtime: e.runtime ? Number(e.runtime) : null,
  }))
}

export async function getTrending(type: 'movie' | 'tv' | 'all', page = 1): Promise<TmdbItem[]> {
  const data = await request<{ results: Record<string, unknown>[] }>(`/trending/${type}/week`, { page })
  return data.results.filter((x) => x.media_type !== 'person').map((x) => mapItem(x, type === 'all' ? undefined : type))
}

export async function getPopular(type: 'movie' | 'tv', page = 1): Promise<TmdbItem[]> {
  const data = await request<{ results: Record<string, unknown>[] }>(`/${type}/popular`, { page })
  return data.results.map((x) => mapItem(x, type))
}
