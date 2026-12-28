/**
 * proxy.ts — tarayici fetch'ini CORS proxy zinciri uzerinden calistiran katman.
 *
 * Sirayla denenir:
 *  1. self-hosted Cloudflare Worker (`settings.proxyUrl`) — /proxy?url=...&ref=...&ua=...
 *  2. proxy.corsfix.com (ucretsiz, aninda yanit, CORS acik)
 *  3. r.jina.ai (ucretsiz okuyucu — HTML'i oldugu gibi dondurur, CORS acik)
 *  4. allorigins / codetabs / cors.eu.org (yedekler)
 *
 * Global `fetch` bir kez sarilir; adapter'lar Node'daki gibi fetch cagirir.
 */

export interface ProxyConfig {
  /** Kendi Cloudflare Worker adresi (bos ise public zincir) */
  workerUrl: string
  /** Public proxy zincirini kullan */
  usePublic: boolean
  /** Tercih sirasi */
  order: string[]
}

const PUBLIC_PROXIES: Record<string, (url: string) => string> = {
  corsfix: (url) => `https://proxy.corsfix.com/?${url}`,
  jina: (url) => `https://r.jina.ai/${url}`,
  allorigins: (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  codetabs: (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  corseu: (url) => `https://cors.eu.org/${url}`,
}

const DEFAULT_ORDER = ['corsfix', 'codetabs', 'allorigins', 'corseu']

/** Proxy'ye gitmeyecek URL'ler: kendi kaynaklarimiz ve CORS'u acik API'ler */
const NEVER_PROXY = [
  /^data:/, /^blob:/, /^https:\/\/api\.themoviedb\.org/, /^https:\/\/image\.tmdb\.org/,
  /^https:\/\/v3-cinemeta\.strem\.io/, /^https:\/\/opensubtitles-v3\.strem\.io/,
  /^https:\/\/subs\d*\.strem\.io/, /^https:\/\/api\.allorigins\.win/,
  /^https:\/\/api\.codetabs\.com/, /^https:\/\/cors\.eu\.org/,
  /^https:\/\/proxy\.corsfix\.com/, /^https:\/\/r\.jina\.ai/,
  /^https:\/\/images\.metahub\.space/, /^https:\/\/api\.dexscreener\.com/,
  /^https:\/\/raw\.githubusercontent\.com\/falsisdev\/anthology\//,
  /^http:\/\/localhost:\d+\/dev-proxy/, /^http:\/\/127\.0\.0\.1:\d+\/dev-proxy/,
]

/** Gelistirme modunda yerel /dev-proxy kullan (vite.config.ts) */
function devProxyBase(): string {
  if (typeof window === 'undefined') return ''
  const h = window.location.hostname
  if (h === 'localhost' || h === '127.0.0.1') return `${window.location.origin}/dev-proxy`
  return ''
}

/**
 * Tek bir kaynak URL'i icin proxy'li tam URL dondurur:
 *   worker (ayarlardan) -> dev-proxy (yalniz localhost) -> null (proxy yok)
 * hls.js yukleyicisi ve video elementi bu URL'i dogrudan kullanir.
 */
export function resolveProxyUrl(url: string, headers: Record<string, string> = {}): string | null {
  if (!isProxyable(url)) return null
  const ref = headers.Referer || headers.referer || ''
  const ua = headers['User-Agent'] || headers['user-agent'] || ''
  const q = new URLSearchParams({ url })
  if (ref) { q.set('ref', ref); q.set('referer', ref) }
  if (ua) q.set('ua', ua)
  const worker = currentConfig.workerUrl.replace(/\/+$/, '')
  if (worker) return `${worker}/proxy?${q.toString()}`
  const dev = devProxyBase()
  if (dev) return `${dev}?${q.toString()}`
  return null
}

export function isProxyable(url: string): boolean {
  return /^https?:\/\//.test(url) && !NEVER_PROXY.some((r) => r.test(url))
}

export interface ProxyRequestOptions {
  referer?: string
  userAgent?: string
  headers?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
}

export async function proxyFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  cfg: ProxyConfig,
  reqOpts: ProxyRequestOptions = {},
): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  if (!isProxyable(url)) return realFetch(input as RequestInfo, init)

  const hdrs = new Headers(init?.headers || {})
  const method = (init?.method || 'GET').toUpperCase()
  const body = init?.body
  const timeout = reqOpts.timeoutMs ?? 9000

  const attempts: Array<(signal: AbortSignal) => Promise<Response>> = []

  const devBase = devProxyBase()
  if (devBase) {
    const q = new URLSearchParams({ url })
    const ref = reqOpts.referer || hdrs.get('Referer') || ''
    const ua = reqOpts.userAgent || hdrs.get('User-Agent') || ''
    if (ref) { q.set('ref', ref); q.set('referer', ref) }
    if (ua) q.set('ua', ua)
    attempts.push((signal) => realFetch(`${devBase}?${q.toString()}`, { method: method === 'GET' ? 'GET' : 'POST', body: method === 'GET' ? undefined : body, signal }))
  }

  if (cfg.workerUrl) {
    const base = cfg.workerUrl.replace(/\/+$/, '')
    const q = new URLSearchParams({ url })
    const ref = reqOpts.referer || hdrs.get('Referer') || ''
    const ua = reqOpts.userAgent || hdrs.get('User-Agent') || ''
    if (ref) { q.set('ref', ref); q.set('referer', ref) }
    if (ua) q.set('ua', ua)
    attempts.push((signal) => realFetch(`${base}/proxy?${q.toString()}`, {
      method: method === 'GET' ? 'GET' : 'POST',
      body: method === 'GET' ? undefined : body,
      signal,
    }))
  }

  if (cfg.usePublic || !cfg.workerUrl) {
    const order = cfg.order?.length ? cfg.order : DEFAULT_ORDER
    for (const key of order) {
      const build = PUBLIC_PROXIES[key]
      if (!build) continue
      if (method !== 'GET') continue
      attempts.push((signal) => realFetch(build(url), {
        method: 'GET',
        headers: { Accept: '*/*' },
        signal,
      }))
    }
  }

  let lastErr: unknown = null
  for (const attempt of attempts) {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), timeout)
    try {
      const res = await attempt(ctrl.signal)
      window.clearTimeout(timer)
      if (res && res.ok) return res
      if (res && res.status >= 400 && res.status < 500 && res.status !== 429) return res
      lastErr = new Error(`proxy HTTP ${res?.status}`)
    } catch (e) {
      window.clearTimeout(timer)
      lastErr = e
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('proxy zinciri basarisiz')
}

let realFetch: typeof fetch = window.fetch.bind(window)
let installed = false
let currentConfig: ProxyConfig = { workerUrl: '', usePublic: true, order: DEFAULT_ORDER }

export function getProxyConfig(): ProxyConfig {
  return currentConfig
}

export function setProxyConfig(cfg: Partial<ProxyConfig>): void {
  currentConfig = { ...currentConfig, ...cfg }
}

/**
 * Global fetch'i proxy'li hale getirir. Adapter'lar `fetch(...)` cagirdiginda
 * buraya duser; `Request` nesnesi ve basit basliklar desteklenir.
 * Onceden kurulmus sarmalayicilar (orn. anthology config shimi) korunur:
 * gercek fetch kurulum anindaki window.fetch'ten alinir.
 */
export function installProxyFetch(): void {
  if (installed) return
  installed = true
  realFetch = window.fetch.bind(window)
  const orig = realFetch
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (!isProxyable(url)) return orig(input as RequestInfo, init)
    const reqHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
    return proxyFetch(input, init, currentConfig, {
      referer: reqHeaders.get('Referer') || reqHeaders.get('referer') || '',
      userAgent: reqHeaders.get('User-Agent') || reqHeaders.get('user-agent') || '',
    })
  }
  ;(window as unknown as { fetch: typeof fetch }).fetch = wrapped as typeof fetch
}

/** Worker / public proxy uzerinden ham metin indir */
export async function proxyText(url: string, opts: ProxyRequestOptions = {}): Promise<string> {
  const res = await proxyFetch(url, undefined, currentConfig, opts)
  return res.text()
}
