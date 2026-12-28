/**
 * sources/index.ts — kaynak kayit defteri ve arama calistiricisi.
 *
 * Kaynaklar `src/sources/providers/*.js` altindaki anthology paketleridir.
 * Vite, `?raw` ile bunlari string olarak paketler; loader.ts bunlari calistirir.
 */
import { evalProviderModule, type ProviderModule } from './loader'
import { installProxyFetch, proxyFetch, getProxyConfig } from './proxy'
import registryJson from './providers/index.json'

export interface ProviderMeta {
  id: string
  name: string
  types: string[]
  enabled: boolean
  logo?: string | null
  file: string
}

export interface SubtitleTrack {
  id: string
  url: string
  lang: string
  language?: string
  label: string
  headers?: Record<string, string>
}

export interface SourceStream {
  provider: string
  providerName: string
  name: string
  title: string
  url: string
  quality: string
  type: string
  headers: Record<string, string>
  subtitles: SubtitleTrack[]
  /** true ise referer/UA basliklari gerekiyor (proxy uzerinden oynatilir) */
  needsProxyHeaders: boolean
}

export interface StreamQuery {
  id: string
  type: 'movie' | 'tv'
  season?: number
  episode?: number
  imdbId?: string
}

export const REGISTRY: ProviderMeta[] = registryJson as ProviderMeta[]

const rawModules = import.meta.glob('./providers/*.js', {
  query: '?raw',
  import: 'default',
}) as Record<string, () => Promise<string>>

const moduleCache = new Map<string, Promise<ProviderModule>>()
const LOCAL_CONFIG_URL =
  'https://raw.githubusercontent.com/falsisdev/anthology/main/config.json'

let configPatched = false

/** Provider'larin uzak config.json istegini yerel kopyayla cevapla (1.5sn timeout'a takilmasin) */
async function patchAnthologyConfig(): Promise<void> {
  if (configPatched) return
  configPatched = true
  try {
    const cfgMod = await import('../sources/anthology-config.json')
    const cfgText = JSON.stringify(cfgMod.default ?? cfgMod)
    const prev = window.fetch.bind(window)
    const patched = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.includes('raw.githubusercontent.com/falsisdev/anthology/main/config.json')) {
        return new Response(cfgText, { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return prev(input, init)
    }
    ;(window as unknown as { fetch: typeof fetch }).fetch = patched as typeof fetch
  } catch {
    /* yerel config yoksa uzak istek denenir */
  }
}

export async function loadProvider(id: string): Promise<ProviderModule> {
  const cached = moduleCache.get(id)
  if (cached) return cached
  const loader = rawModules[`./providers/${id}.js`]
  if (!loader) throw new Error(`kaynak dosyasi yok: ${id}`)
  const promise = (async () => {
    await patchAnthologyConfig()
    installProxyFetch()
    const source = await loader()
    return evalProviderModule(source, id)
  })()
  moduleCache.set(id, promise)
  try {
    return await promise
  } catch (e) {
    moduleCache.delete(id)
    throw e
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('zaman asimi')), ms)
    promise.then(
      (v) => { window.clearTimeout(timer); resolve(v) },
      (e) => { window.clearTimeout(timer); reject(e) },
    )
  })
}

function normalizeStream(
  raw: Record<string, unknown>,
  providerId: string,
  providerName: string,
): SourceStream | null {
  const url = String(raw.url ?? raw.streamUrl ?? raw.file ?? '')
  if (!/^https?:\/\//.test(url)) return null
  const headers: Record<string, string> = {}
  const srcHeaders = (raw.headers as Record<string, string> | undefined) ||
    ((raw.behaviorHints as { proxyHeaders?: { request?: Record<string, string> } } | undefined)?.proxyHeaders?.request) ||
    {}
  for (const [k, v] of Object.entries(srcHeaders)) {
    if (typeof v === 'string') headers[k] = v
  }
  const rawSubs = Array.isArray(raw.subtitles) ? (raw.subtitles as Record<string, unknown>[]) : []
  const subtitles: SubtitleTrack[] = rawSubs
    .map((s, i): SubtitleTrack | null => {
      const su = String(s.url ?? s.file ?? s.link ?? '')
      if (!/^https?:\/\//.test(su)) return null
      const lang = String(s.language ?? s.lang ?? 'und').slice(0, 8)
      return {
        id: `${providerId}-sub-${i}`,
        url: su,
        lang,
        language: lang,
        label: String(s.label ?? s.title ?? s.name ?? lang),
        headers: (s.headers as Record<string, string> | undefined) || headers,
      }
    })
    .filter((x): x is SubtitleTrack => x !== null)

  const type = String(raw.type ?? raw.format ?? 'hls').toLowerCase()
  const quality = String(raw.quality ?? 'auto')
  const name = String(raw.name ?? providerName)
  const title = String(raw.title ?? raw.name ?? providerName)
  return {
    provider: providerId,
    providerName,
    name,
    title,
    url,
    quality,
    type,
    headers,
    subtitles,
    needsProxyHeaders: Object.keys(headers).length > 0,
  }
}

/** Tek bir kaynaktan akis listesini cek */
export async function fetchFromProvider(
  meta: ProviderMeta,
  q: StreamQuery,
  timeoutMs = 25000,
): Promise<SourceStream[]> {
  const mod = await loadProvider(meta.id)
  if (typeof mod.getStreams !== 'function') return []
  void timeoutMs
  const fn = mod.getStreams
  const args: unknown[] =
    q.type === 'tv'
      ? [q.id, 'tv', q.season ?? 1, q.episode ?? 1]
      : [q.id, 'movie', q.season ?? 1, q.episode ?? 1]
  const result = await withTimeout(Promise.resolve(fn.apply(mod, args)), timeoutMs)
  // Bazi kaynaklar {sources:[...]} dondurebilir; cogu dizi
  const list = Array.isArray(result)
    ? result
    : Array.isArray((result as { streams?: unknown[] } | null)?.streams)
      ? ((result as { streams: unknown[] }).streams)
      : Array.isArray((result as { sources?: unknown[] } | null)?.sources)
        ? ((result as { sources: unknown[] }).sources)
        : []
  const out: SourceStream[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const norm = normalizeStream(item as Record<string, unknown>, meta.id, meta.name)
    if (norm) out.push(norm)
  }
  return out
}

export interface ProviderResult {
  provider: ProviderMeta
  streams: SourceStream[]
  error?: string
  ms: number
}

/**
 * Secili kaynaklari sinirli eszamanlilikla tara (public proxy'leri bogmamak icin).
 * `concurrency` = ayni anda taranan kaynak sayisi.
 */
export async function searchStreams(
  q: StreamQuery,
  enabledIds: string[],
  onResult?: (r: ProviderResult) => void,
  concurrency = 4,
): Promise<ProviderResult[]> {
  const byId = new Map(REGISTRY.map((m) => [m.id, m]))
  // enabledIds sirasi oncelik sirasidir (kullanici sonradan acilanlar one gelir)
  const metas = enabledIds.map((id) => byId.get(id)).filter((m): m is ProviderMeta => !!m)
  const results: ProviderResult[] = new Array(metas.length)
  let cursor = 0
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = cursor++
      if (i >= metas.length) return
      const meta = metas[i]
      const t0 = performance.now()
      try {
        const streams = await fetchFromProvider(meta, q)
        const r: ProviderResult = { provider: meta, streams, ms: Math.round(performance.now() - t0) }
        results[i] = r
        onResult?.(r)
      } catch (e) {
        const r: ProviderResult = {
          provider: meta,
          streams: [],
          error: e instanceof Error ? e.message : String(e),
          ms: Math.round(performance.now() - t0),
        }
        results[i] = r
        onResult?.(r)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, metas.length) }, () => worker()))
  return results.filter(Boolean)
}

/** Stream URL'ini oynatilabilir hale getir: basliklar gerekiyorsa worker proxy kullan */
export function proxiedStreamUrl(stream: SourceStream): string {
  const cfg = getProxyConfig()
  if (!stream.needsProxyHeaders || !cfg.workerUrl) return stream.url
  const base = cfg.workerUrl.replace(/\/+$/, '')
  const q = new URLSearchParams({ url: stream.url })
  const ref = stream.headers.Referer || stream.headers.referer
  const ua = stream.headers['User-Agent'] || stream.headers['user-agent']
  if (ref) q.set('ref', ref)
  if (ua) q.set('ua', ua)
  return `${base}/proxy?${q.toString()}`
}

export { proxyFetch }
