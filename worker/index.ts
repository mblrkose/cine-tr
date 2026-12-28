/**
 * CineTR CORS proxy — Cloudflare Worker (ucretsiz katman).
 *
 *   GET /proxy?url=<encoded>&ref=<referer>&ua=<user-agent>
 *   GET /health
 *
 * Kaynak sitelerin Referer/User-Agent zorunlulugunu asar ve CORS basliklari
 * ekler. Buyuk HLS segmentleri tamponlanmadan, dogrudan akitilir.
 */

interface Env {
  /** Ileride kisitlama icin: ALLOW_ORIGINS = "https://mblrkos.github.io" */
  ALLOW_ORIGINS?: string
}

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': '*',
}

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

const BLOCKED_HOSTS = [
  'localhost', '127.0.0.1', '0.0.0.0', '169.254.169.254', 'metadata.google.internal',
]

function isBlocked(host: string): boolean {
  const h = host.toLowerCase()
  if (BLOCKED_HOSTS.includes(h)) return true
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true
  if (h.endsWith('.local')) return true
  return false
}

/** Buyuk medya segmentlerine saldiri gorunumlu kisa timeout uygulama; sadece baglanti ve ilk yanit sinirli */
function buildUpstreamHeaders(url: URL, ref: string, ua: string): Headers {
  const headers = new Headers()
  headers.set('User-Agent', ua || DEFAULT_UA)
  headers.set('Accept', '*/*')
  headers.set('Accept-Language', 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7')
  // Vixolity / storagegridlink gibi CDN'ler fazla baslikta bekletebiliyor: minimal tut
  if (/vixolity\.com|storagegridlink\.top/.test(url.hostname)) {
    headers.delete('Accept')
    headers.delete('Accept-Language')
  }
  if (ref) {
    headers.set('Referer', ref)
    try {
      headers.set('Origin', new URL(ref).origin)
    } catch {
      /* gecersiz ref */
    }
  }
  return headers
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'cinetr-proxy', version: 2 }), {
        headers: { 'Content-Type': 'application/json', ...CORS },
      })
    }

    if (url.pathname !== '/proxy') {
      return new Response('not found', { status: 404, headers: CORS })
    }

    const target = url.searchParams.get('url')
    if (!target) return new Response('missing url', { status: 400, headers: CORS })

    let t: URL
    try {
      t = new URL(target)
    } catch {
      return new Response('bad url', { status: 400, headers: CORS })
    }
    if (t.protocol !== 'http:' && t.protocol !== 'https:') {
      return new Response('bad protocol', { status: 400, headers: CORS })
    }
    if (isBlocked(t.hostname)) return new Response('blocked host', { status: 403, headers: CORS })

    const ref = url.searchParams.get('ref') || url.searchParams.get('referer') || ''
    const ua = url.searchParams.get('ua') || DEFAULT_UA
    const headers = buildUpstreamHeaders(t, ref, ua)

    let body: ArrayBuffer | undefined
    if (request.method === 'POST') {
      body = await request.arrayBuffer()
      const ct = request.headers.get('Content-Type')
      if (ct) headers.set('Content-Type', ct)
    }

    try {
      // upstream'e saatlik/zorunlu gzip gonderme: hls.js'in kendisi cozsun, akis kesilmesin
      headers.set('Accept-Encoding', 'identity')
      const upstream = await fetch(t.toString(), {
        method: request.method === 'POST' ? 'POST' : 'GET',
        headers,
        body,
        redirect: 'follow',
      })

      const out = new Headers(CORS)
      const ct = upstream.headers.get('Content-Type')
      if (ct) out.set('Content-Type', ct)
      const len = upstream.headers.get('Content-Length')
      if (len) out.set('Content-Length', len)
      out.set('Cache-Control', 'no-store')

      return new Response(upstream.body, { status: upstream.status, headers: out })
    } catch (e) {
      return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'upstream failed' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', ...CORS },
      })
    }
  },
}
