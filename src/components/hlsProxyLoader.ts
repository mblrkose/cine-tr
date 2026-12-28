/**
 * hlsProxyLoader.ts — hls.js icin proxy'li yukleyici.
 *
 * hls.js manifest, varyant, ses/altyazi alt playlisti ve segment isteklerinin
 * TAMAMINI `loader.load(context, config, callbacks)` uzerinden yapar.
 *
 *  - Worker (ayarlardaki Cloudflare Worker) veya gelistirme proxy'si varsa:
 *    istek dogrudan proxy URL'ine (resolveProxyUrl) gider; cevabi proxy aktarir.
 *  - Hicbiri yoksa: public proxy zinciri (proxyFetch) ile cevap alinir.
 *
 * Tarayicinin kendi XHR'si kaynak sitelere gidemez (CORS).
 */
import Hls from 'hls.js'
import type { LoaderContext, LoaderConfiguration, LoaderCallbacks } from 'hls.js'
import { resolveProxyUrl, proxyFetch, isProxyable } from '../sources/proxy'
import type { SourceStream } from '../sources'

export interface LoaderOptions {
  workerUrl: string
  usePublic: boolean
  headers: Record<string, string>
}

type ProxyCallbacks = {
  onSuccess?: (response: { url: string; data: unknown }, stats: unknown, context: unknown, networkDetails: unknown) => void
  onError?: (error: { code: number; text: string }, context: unknown, networkDetails: unknown) => void
}

/** Public proxy zinciri uzerinden cevabi ArrayBuffer olarak al (worker yoksa) */
async function fetchViaPublic(url: string, opts: LoaderOptions, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await proxyFetch(url, undefined, { workerUrl: '', usePublic: true, order: [] }, {
    referer: opts.headers.Referer || opts.headers.referer,
    userAgent: opts.headers['User-Agent'] || opts.headers['user-agent'],
    signal,
    timeoutMs: 12000,
  })
  if (!res.ok) throw new Error(`proxy HTTP ${res.status}`)
  return res.arrayBuffer()
}

export function createHlsLoaderClass(opts: LoaderOptions): typeof Hls.DefaultConfig.loader {
  const Base = Hls.DefaultConfig.loader

  return class ProxyHlsLoader extends Base {
    load(context: LoaderContext, config: LoaderConfiguration, callbacks: LoaderCallbacks<LoaderContext>): void {
      const ctx = context as unknown as { url?: string; responseType?: string }
      const url = String(ctx.url || '')
      const cbs = callbacks as unknown as ProxyCallbacks

      // 1) Worker veya dev proxy varsa: hls.js dogrudan proxy URL'ine XHR atar
      const viaWorker = resolveProxyUrl(url, opts.headers)
      if (viaWorker) {
        return super.load({ ...(context as object), url: viaWorker } as LoaderContext, config, callbacks)
      }

      // 2) Public proxy zinciri: cevabi topla, hls'e ver
      if (isProxyable(url)) {
        const isBinary = Boolean(ctx.responseType === 'arraybuffer')
        fetchViaPublic(url, opts, (this as unknown as { controller?: AbortController }).controller?.signal)
          .then((buf) => {
            const data: unknown = isBinary ? buf : new TextDecoder('utf-8').decode(buf)
            cbs.onSuccess?.({ url, data }, {}, context, null)
          })
          .catch((e: unknown) => {
            cbs.onError?.({ code: 0, text: e instanceof Error ? e.message : 'proxy error' }, context, null)
          })
        return
      }

      // 3) proxy'lenemeyen URL (data/blob) — dogrudan yukle
      return super.load(context, config, callbacks)
    }
  } as unknown as typeof Hls.DefaultConfig.loader
}

export function streamLoaderOptions(stream: SourceStream, workerUrl: string, usePublic: boolean): LoaderOptions {
  return { workerUrl, usePublic, headers: stream.headers || {} }
}
