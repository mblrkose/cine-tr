/**
 * store.ts — zustand tabanli uygulama durumu + localStorage kaliciligi.
 * Listem, gecmis, izledim ve ayarlar buradan yonetilir.
 */
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { REGISTRY, type ProviderMeta } from '../sources'
import { setProxyConfig } from '../sources/proxy'
import type { Lang } from './i18n'

export interface MediaRef {
  id: string
  type: 'movie' | 'tv'
  title: string
  poster: string | null
  year: string
  rating?: number
}

export interface WatchlistEntry extends MediaRef {
  addedAt: number
}

export interface HistoryEntry extends MediaRef {
  season?: number
  episode?: number
  provider?: string
  /** saniye */
  progress: number
  duration: number
  at: number
  episodeTitle?: string
}

export interface WatchedEntry {
  id: string
  type: 'movie' | 'tv'
  /** dizi icin sezon -> bolum listesi */
  seasons?: Record<number, number[]>
  at: number
}

export interface Settings {
  lang: Lang
  subtitleLang: 'auto' | 'tr' | 'en'
  tmdbKey: string
  proxyUrl: string
  usePublicProxy: boolean
  orderedEnabled: string[]
}

export interface AppState {
  settings: Settings
  watchlist: WatchlistEntry[]
  history: HistoryEntry[]
  watched: WatchedEntry[]
  searchHistory: string[]
  setLang: (l: Lang) => void
  updateSettings: (patch: Partial<Settings>) => void
  toggleProvider: (id: string) => void
  setAllProviders: (on: boolean) => void
  toggleWatchlist: (m: MediaRef) => void
  inWatchlist: (id: string, type: string) => boolean
  setHistory: (e: Omit<HistoryEntry, 'at'>) => void
  removeHistory: (id: string, type: string, season?: number, episode?: number) => void
  clearHistory: () => void
  toggleWatched: (m: MediaRef, season?: number, episode?: number) => void
  isWatched: (id: string, type: string, season?: number, episode?: number) => boolean
  addSearch: (q: string) => void
  clearSearchHistory: () => void
  getProgress: (id: string, type: string, season?: number, episode?: number) => HistoryEntry | undefined
  importData: (data: Partial<AppState>) => void
  resetAll: () => void
}

/**
 * Varsayilan oncelik: film/dizi kaynaklari once, anime kaynaklari sonra
 * (anime kaynaklari film aramasinda genelde bos doner ya da yavas kalir).
 * Dizi kaynaklari film kaynaklarindan once — dizi aramasi daha zor.
 */
const PRIORITY_FIRST = ['dizibox', 'ddizi', 'dizibak', 'dizimom', 'diziyou', 'diziboxizle', 'yabancidizi', 'tvdiziler', 'dizipod', 'trdiziizle', 'ddizibox', 'diziwatch', 'filmmodu', 'hdfilmcehennemi', 'hdfilmdelisi', 'hdfilmizle', 'kultfilmler', 'liderfilmizle', 'setfilmizle', 'sinemacx']
const PRIORITY_LAST = ['animecix', 'animeprax', 'animom', 'anizium', 'anizm', 'asyaanimeleri', 'sonanime', 'seicode']

function prioritizeProviders(ids: string[]): string[] {
  const set = new Set(ids)
  const first = PRIORITY_FIRST.filter((id) => set.has(id))
  const last = PRIORITY_LAST.filter((id) => set.has(id))
  const middle = ids.filter((id) => !first.includes(id) && !last.includes(id))
  return [...first, ...middle, ...last]
}

const DEFAULT_SETTINGS: Settings = {
  lang: 'tr',
  subtitleLang: 'auto',
  tmdbKey: '',
  proxyUrl: '',
  usePublicProxy: true,
  orderedEnabled: prioritizeProviders(REGISTRY.filter((p) => p.enabled).map((p) => p.id)),
}

function storageAvailable(): boolean {
  try {
    const k = '__cinetr_test__'
    window.localStorage.setItem(k, '1')
    window.localStorage.removeItem(k)
    return true
  } catch {
    return false
  }
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_SETTINGS,
      watchlist: [],
      history: [],
      watched: [],
      searchHistory: [],

      setLang: (lang) =>
        set((s) => ({ settings: { ...s.settings, lang } })),

      updateSettings: (patch) =>
        set((s) => {
          const settings = { ...s.settings, ...patch }
          if (patch.proxyUrl !== undefined || patch.usePublicProxy !== undefined) {
            setProxyConfig({
              workerUrl: settings.proxyUrl.trim(),
              usePublic: settings.usePublicProxy,
            })
          }
          return { settings }
        }),

      toggleProvider: (id) =>
        set((s) => {
          const has = s.settings.orderedEnabled.includes(id)
          const orderedEnabled = has
            ? s.settings.orderedEnabled.filter((x) => x !== id)
            : [id, ...s.settings.orderedEnabled]
          return { settings: { ...s.settings, orderedEnabled } }
        }),

      setAllProviders: (on) =>
        set((s) => ({
          settings: {
            ...s.settings,
            orderedEnabled: on ? REGISTRY.map((p) => p.id).reverse() : [],
          },
        })),

      toggleWatchlist: (m) =>
        set((s) => {
          const exists = s.watchlist.some((w) => w.id === m.id && w.type === m.type)
          if (exists) {
            return { watchlist: s.watchlist.filter((w) => !(w.id === m.id && w.type === m.type)) }
          }
          return {
            watchlist: [
              { ...m, addedAt: Date.now() },
              ...s.watchlist,
            ].slice(0, 500),
          }
        }),

      inWatchlist: (id, type) => get().watchlist.some((w) => w.id === id && w.type === type),

      setHistory: (e) =>
        set((s) => {
          const idx = s.history.findIndex(
            (h) => h.id === e.id && h.type === e.type && h.season === e.season && h.episode === e.episode,
          )
          const entry: HistoryEntry = { ...e, at: Date.now() }
          const rest = idx >= 0 ? s.history.filter((_, i) => i !== idx) : s.history
          return { history: [entry, ...rest].slice(0, 200) }
        }),

      removeHistory: (id, type, season, episode) =>
        set((s) => ({
          history: s.history.filter(
            (h) => !(h.id === id && h.type === type && h.season === season && h.episode === episode),
          ),
        })),

      clearHistory: () => set({ history: [] }),

      toggleWatched: (m, season, episode) =>
        set((s) => {
          const existing = s.watched.find((w) => w.id === m.id && w.type === m.type)
          if (m.type === 'tv' && season !== undefined && episode !== undefined) {
            if (!existing) {
              return { watched: [{ id: m.id, type: m.type, seasons: { [season]: [episode] }, at: Date.now() }, ...s.watched] }
            }
            const seasons = { ...(existing.seasons || {}) }
            const list = new Set(seasons[season] || [])
            if (list.has(episode)) list.delete(episode)
            else list.add(episode)
            seasons[season] = [...list].sort((a, b) => a - b)
            const next = s.watched.map((w) => (w.id === m.id && w.type === m.type ? { ...w, seasons, at: Date.now() } : w))
            return { watched: next }
          }
          if (existing) return { watched: s.watched.filter((w) => !(w.id === m.id && w.type === m.type)) }
          return { watched: [{ id: m.id, type: m.type, at: Date.now() }, ...s.watched] }
        }),

      isWatched: (id, type, season, episode) => {
        const w = get().watched.find((x) => x.id === id && x.type === type)
        if (!w) return false
        if (type === 'tv' && season !== undefined && episode !== undefined) {
          return (w.seasons?.[season] || []).includes(episode)
        }
        return true
      },

      addSearch: (q) =>
        set((s) => {
          const clean = q.trim()
          if (!clean) return {}
          return { searchHistory: [clean, ...s.searchHistory.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12) }
        }),

      clearSearchHistory: () => set({ searchHistory: [] }),

      getProgress: (id, type, season, episode) =>
        get().history.find(
          (h) => h.id === id && h.type === type && h.season === season && h.episode === episode,
        ),

      importData: (data) =>
        set((s) => ({
          settings: { ...s.settings, ...(data.settings || {}) },
          watchlist: Array.isArray(data.watchlist) ? (data.watchlist as WatchlistEntry[]) : s.watchlist,
          history: Array.isArray(data.history) ? (data.history as HistoryEntry[]) : s.history,
          watched: Array.isArray(data.watched) ? (data.watched as WatchedEntry[]) : s.watched,
          searchHistory: Array.isArray(data.searchHistory) ? (data.searchHistory as string[]) : s.searchHistory,
        })),

      resetAll: () => {
        try {
          const keys = ['cinetr:settings', 'cinetr:watchlist', 'cinetr:history', 'cinetr:watched', 'cinetr:search']
          keys.forEach((k) => localStorage.removeItem(k))
        } catch {
          /* yoksay */
        }
        set({ settings: DEFAULT_SETTINGS, watchlist: [], history: [], watched: [], searchHistory: [] })
      },
    }),
    {
      name: 'cinetr:store',
      storage: createJSONStorage(() => (storageAvailable() ? localStorage : memoryStorage())),
      version: 1,
      partialize: (s) => ({
        settings: s.settings,
        watchlist: s.watchlist,
        history: s.history,
        watched: s.watched,
        searchHistory: s.searchHistory,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          // eski surumden kalan alan adi: enabledProviders -> orderedEnabled
          const raw = state.settings as unknown as { orderedEnabled?: string[]; enabledProviders?: string[] }
          if (!Array.isArray(raw.orderedEnabled)) {
            raw.orderedEnabled = Array.isArray(raw.enabledProviders)
              ? [...raw.enabledProviders].reverse()
              : DEFAULT_SETTINGS.orderedEnabled
          }
          setProxyConfig({
            workerUrl: state.settings.proxyUrl?.trim() || '',
            usePublic: state.settings.usePublicProxy !== false,
          })
        }
      },
    },
  ),
)

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => { data.delete(k) },
    setItem: (k, v) => { data.set(k, v) },
  }
}

/** Secili kaynak meta listesi */
export function enabledProviderMetas(ids: string[]): ProviderMeta[] {
  return REGISTRY.filter((m) => ids.includes(m.id))
}
