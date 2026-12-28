/**
 * pull-sources.mjs — falssisdev/anthology deposundan kaynak adapterlerini indirir.
 *
 * Kullanim: node scripts/pull-sources.mjs [providerId ...]
 * Cikti: src/sources/providers/<id>.js (ES modul sarmalayicisi ile)
 *
 * Not: Kaynaklar ucuncu taraf sitelerden icerik ceken scraper'lardir; yalnizca
 * kullanici tarafindan secildiginde ve `enabled` ile calisir.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT_DIR = path.join(ROOT, 'src', 'sources', 'providers')
const MANIFEST_PATH = path.join(__dirname, 'anthology-manifest.json')
const RAW_BASE = 'https://raw.githubusercontent.com/falsisdev/anthology/main/'

const DEFAULT_ENABLED = new Set([
  'hdfilmcehennemi', 'filmmodu', 'kultfilmler', 'hdfilmizle', 'hdfilmdelisi',
  'setfilmizle', 'liderfilmizle', 'sinemacx', 'ddizi', 'ddizibox', 'dizibak',
  'diziboxizle', 'dizimom', 'dizipod', 'diziyou', 'trdiziizle', 'tvdiziler',
  'yabancidizi', 'animecix', 'animeprax', 'animom', 'anizium', 'anizm',
  'asyaanimeleri', 'diziwatch', 'seicode', 'sonanime',
])

const SKIP = new Set(['anthology_tv', 'anthology_plus', 'youtube_dizifilm', 'puhutv', 'webteizle', 'anthology_diziler'])

async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'))
  const wanted = new Set(process.argv.slice(2))
  await mkdir(OUT_DIR, { recursive: true })

  const scrapers = (manifest.scrapers || []).filter((s) => {
    const id = s.id
    if (SKIP.has(id)) return false
    if (wanted.size) return wanted.has(id)
    return true
  })

  const index = []
  for (const s of scrapers) {
    const id = s.id
    const rel = s.filename || `providers/${id}.js`
    const url = RAW_BASE + rel
    try {
      const res = await fetch(url)
      if (!res.ok) {
        console.warn(`[skip] ${id}: HTTP ${res.status}`)
        continue
      }
      const src = await res.text()
      if (src.length < 200 || /^404/.test(src.trim())) {
        console.warn(`[skip] ${id}: bos/gecersiz dosya`)
        continue
      }
      await writeFile(path.join(OUT_DIR, `${id}.js`), src, 'utf8')
      index.push({
        id,
        name: s.name || id,
        types: (s.supportedTypes || ['movie', 'tv']).filter((t) => ['movie', 'tv', 'series'].includes(t)),
        enabled: DEFAULT_ENABLED.has(id),
        logo: s.logo || null,
        file: `./providers/${id}.js`,
      })
      console.log(`[ok] ${id} (${Math.round(src.length / 1024)} KB)`)
    } catch (e) {
      console.warn(`[err] ${id}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  await writeFile(
    path.join(OUT_DIR, 'index.json'),
    JSON.stringify(index, null, 2) + '\n',
    'utf8',
  )
  console.log(`\n${index.length} kaynak -> src/sources/providers/`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
