import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Gelistirme sunucusunda /dev-proxy?url=... — uretimdeki Cloudflare Worker'in
 * (worker/index.ts) yerine gecen yerel test kopyasi. Yalnizca `npm run dev`
 * sirasinda vardir; build ciktisinda yer almaz.
 */
function devProxyPlugin(): Plugin {
  return {
    name: 'cinetr-dev-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/dev-proxy')) return next()
        try {
          const u = new URL(req.url, 'http://localhost')
          const target = u.searchParams.get('url')
          if (!target) { res.statusCode = 400; res.end('missing url'); return }
          const ref = u.searchParams.get('ref') || u.searchParams.get('referer') || ''
          const ua = u.searchParams.get('ua') || ''
          const headers: Record<string, string> = {
            'User-Agent': ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          }
          if (!/speedtest\.storagegridlink\.top|vixolity\.com/.test(target)) {
            headers.Accept = '*/*'
            headers['Accept-Language'] = 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
          }
          if (ref) {
            headers.Referer = ref
            try { headers.Origin = new URL(ref).origin } catch { /* yoksay */ }
          }
          const ctrl = new AbortController()
          const timer = setTimeout(() => ctrl.abort(), 20000)
          const upstream = await fetch(target, { headers, redirect: 'follow', signal: ctrl.signal })
          clearTimeout(timer)
          res.statusCode = upstream.status
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Expose-Headers', '*')
          const ct = upstream.headers.get('content-type')
          if (ct) res.setHeader('Content-Type', ct)
          const cl = upstream.headers.get('content-length')
          if (cl) res.setHeader('Content-Length', cl)
          if (req.method === 'HEAD') { res.end(); return }
          const buf = Buffer.from(await upstream.arrayBuffer())
          res.setHeader('Content-Length', String(buf.length))
          res.end(buf)
        } catch (e) {
          res.statusCode = 502
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(String(e instanceof Error ? e.message : e))
        }
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), devProxyPlugin()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          hls: ['hls.js'],
          vendor: ['react', 'react-dom', 'react-router-dom', 'zustand'],
        },
      },
    },
  },
  server: { port: 4174 },
})
