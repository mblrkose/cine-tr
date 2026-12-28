/**
 * subtitle.ts — acik altyazi motoru.
 *
 * 1) OpenSubtitles v3 (Stremio addonu — anahtarsiz, CORS acik): film ve dizi
 *    icin IMDB id'siyle altyazi listesi doner.
 * 2) Kaynaklarin kendi altyazilari (adapter `subtitles` alani).
 * 3) SRT -> VTT cevirici; VTT zaten varsa oldugu gibi kullanilir.
 */
import type { SubtitleTrack } from '../sources'

export interface SubtitleCandidate extends SubtitleTrack {
  origin: 'source' | 'external'
  score: number
  release?: string
  downloads?: number
}

interface OSSubtitle {
  id: string
  url: string
  lang: string
  SubEncoding?: string
  subtitleFileName?: string
  movieReleaseName?: string
  releaseGroup?: string
  downloads?: number
}

const OS_BASE = 'https://opensubtitles-v3.strem.io/subtitles'

const LANG_ALIASES: Record<string, string> = {
  tur: 'tr', tr: 'tr', turkish: 'tr', türkçe: 'tr',
  eng: 'en', en: 'en', english: 'en', ingilizce: 'en',
  ger: 'de', deu: 'de', de: 'de', fre: 'fr', fra: 'fr', fr: 'fr',
  spa: 'es', es: 'es', ita: 'it', it: 'it', por: 'pt', pt: 'pt',
  ara: 'ar', ar: 'ar', rus: 'ru', ru: 'ru', jpn: 'ja', ja: 'ja',
}

export function normalizeLang(code: string | undefined | null): string {
  if (!code) return 'und'
  const c = code.toLowerCase().slice(0, 3)
  return LANG_ALIASES[code.toLowerCase()] || LANG_ALIASES[c] || c
}

/** OpenSubtitles v3 listesini getir (anahtarsiz; sadece IMDB id ile) */
export async function fetchOpenSubtitles(
  imdbId: string,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number,
): Promise<SubtitleCandidate[]> {
  if (!/^tt\d+/.test(imdbId)) return []
  const path = type === 'tv' ? `${imdbId}:${season ?? 1}:${episode ?? 1}` : imdbId
  try {
    const res = await fetch(`${OS_BASE}/${type === 'tv' ? 'series' : 'movie'}/${path}.json`)
    if (!res.ok) return []
    const data = (await res.json()) as { subtitles?: OSSubtitle[] }
    const list = data.subtitles || []
    return list.map((s) => ({
      id: `os-${s.id}`,
      url: s.url,
      lang: normalizeLang(s.lang),
      language: normalizeLang(s.lang),
      label: cleanFileName(s.subtitleFileName || ''),
      origin: 'external' as const,
      score: 0,
      release: s.movieReleaseName || s.releaseGroup,
      downloads: s.downloads,
    }))
  } catch {
    return []
  }
}

function cleanFileName(name: string): string {
  return name.replace(/\.(srt|vtt|ass|ssa|sub)$/i, '').replace(/[._]+/g, ' ').trim()
}

export function subtitleScore(c: SubtitleCandidate, preferred: 'auto' | 'tr' | 'en'): number {
  let score = 0
  if (preferred !== 'auto') {
    if (c.lang === preferred) score += 60
    else if (c.lang === 'en') score += 15
    else score += 5
  } else {
    if (c.lang === 'tr') score += 40
    else if (c.lang === 'en') score += 30
  }
  if (c.origin === 'source') score += 25
  if (c.release) score += 5
  if (typeof c.downloads === 'number') score += Math.min(20, Math.log10(c.downloads + 1) * 4)
  return score
}

/** Kaynak + harici adaylari birlestir, skorla sirala, dilleri tekillestir */
export function mergeSubtitles(
  sourceSubs: SubtitleTrack[],
  external: SubtitleCandidate[],
  preferred: 'auto' | 'tr' | 'en',
): SubtitleCandidate[] {
  const all: SubtitleCandidate[] = [
    ...sourceSubs.map((s) => ({
      ...s,
      lang: normalizeLang(s.lang || s.language),
      language: normalizeLang(s.language || s.lang),
      origin: 'source' as const,
      score: 0,
    })),
    ...external,
  ].map((c) => ({ ...c, score: subtitleScore(c, preferred) }))

  all.sort((a, b) => b.score - a.score)

  // Ayni dil + ayni dosyadan tekrar varsa ilkini tut
  const seen = new Set<string>()
  const out: SubtitleCandidate[] = []
  for (const c of all) {
    const key = `${c.lang}:${c.label.slice(0, 24)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c)
  }
  return out
}

/** SRT metnini VTT'ye cevir */
export function srtToVtt(srt: string): string {
  const clean = srt.replace(/^\uFEFF/, '').replace(/\r/g, '')
  const blocks = clean.split(/\n{2,}/)
  const out: string[] = ['WEBVTT', '']
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    if (!lines.length) continue
    let idx = 0
    if (/^\d+$/.test(lines[0].trim())) idx = 1
    const time = lines[idx]
    if (!time || !time.includes('-->')) continue
    const vttTime = time
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
      .replace(/(\d{2}:\d{2}),(\d{3})/g, '00:$1.$2')
      .trim()
    const text = lines.slice(idx + 1).join('\n')
    out.push(vttTime, text, '')
  }
  return out.join('\n')
}

/**
 * Altyazi dosyasini indir ve VTT metnine cevir.
 *
 * Bilinen bir kaynak tuzağı: bazi kaynaklar "sub_en.gif" gibi URL'ler dondurur
 * ama icerik aslinda bir HLS playlist'idir (#EXTM3U ... tek segment URL).
 * Bu durumda playlist'teki segmentin kendisi indirilir.
 */
export async function fetchSubtitleAsVtt(
  c: SubtitleCandidate,
  proxyFetchFn?: (url: string, headers?: Record<string, string>) => Promise<Response>,
): Promise<string> {
  const headers: Record<string, string> = { ...(c.headers || {}) }
  const get = async (url: string): Promise<Response> => {
    if (proxyFetchFn) return proxyFetchFn(url, headers)
    // dogrudan dene; CORS hatasinda proxy zinciri
    try {
      const r = await fetch(url)
      if (r.ok) return r
    } catch {
      /* CORS olabilir */
    }
    return fetch(url, { headers })
  }

  let res = await get(c.url)
  if (!res.ok) throw new Error(`altyazi HTTP ${res.status}`)
  let text = await res.text()
  let head = text.slice(0, 200).trim()

  // HLS altyazi playlisti mi?
  if (head.startsWith('#EXTM3U')) {
    const segLines = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    const segUrl = segLines[0]
    if (!segUrl) throw new Error('altyazi playlisti bos')
    const abs = new URL(segUrl, c.url).toString()
    const res2 = await get(abs)
    if (!res2.ok) throw new Error(`altyazi segmenti HTTP ${res2.status}`)
    text = await res2.text()
    head = text.slice(0, 200).trim()
  }

  if (head.startsWith('WEBVTT')) return text
  if (text.includes('-->')) return srtToVtt(text)
  throw new Error('altyazi formati desteklenmiyor')
}

/** Altyazi metnini <track> benzeri kullanmak icin Blob URL yap */
export function vttBlobUrl(vtt: string): string {
  return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt;charset=utf-8' }))
}

export function langLabel(lang: string): string {
  const map: Record<string, string> = {
    tr: 'Türkçe', en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español',
    it: 'Italiano', pt: 'Português', ru: 'Русский', ar: 'العربية', ja: '日本語',
    ko: '한국어', zh: '中文', nl: 'Nederlands', pl: 'Polski', sv: 'Svenska',
  }
  return map[lang] || lang.toUpperCase()
}
