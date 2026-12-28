/** About.tsx — gelistirici, projeler ve yasal not. */
import { useStore } from '../lib/store'
import { translate } from '../lib/i18n'

const PROJECTS = [
  { name: 'Daktilo', desc: 'Sessiz saatler için, tamamen tarayıcıda çalışan yazı makinesi', url: 'https://mblrkose.github.io/daktilo/' },
  { name: 'LETTERBLADE', desc: 'Type-to-survive dungeon arena + sunucusuz müzik çalar', url: 'https://github.com/mblrkose/letterblade' },
  { name: 'WingetHub', desc: 'Winget ve Chocolatey paket arama arayüzü', url: 'https://wingethub.netlify.app/' },
  { name: 'Music Çalar', desc: 'YouTube Music tarzı masaüstü çalar (Electron + React)', url: 'https://github.com/mblrkose/music-cala' },
]

export function AboutPage() {
  const lang = useStore((s) => s.settings.lang)
  const t = (k: string) => translate(lang, k)
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 fade-in">
      <div className="flex items-center gap-4 mb-8">
        <div className="h-20 w-20 rounded-2xl bg-accent flex items-center justify-center text-3xl font-black">C</div>
        <div>
          <h1 className="text-3xl font-black tracking-tight">CineTR</h1>
          <p className="text-white/55 text-sm">{t('tagline')}</p>
        </div>
      </div>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-2">{t('about_title')}</h2>
        <p className="text-sm text-white/70 leading-relaxed mb-3">{t('about_body')}</p>
        <p className="text-xs text-white/40 leading-relaxed">{t('about_legal')}</p>
      </section>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-3">{t('about_built_by')}</h2>
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-full bg-gradient-to-br from-accent to-amber-400 flex items-center justify-center font-bold">MK</div>
          <div>
            <a href="https://github.com/mblrkose" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-accent">Mustafa Köse</a>
            <div className="text-xs text-white/45 flex flex-wrap gap-x-3">
              <a href="https://github.com/mblrkose" target="_blank" rel="noopener noreferrer" className="hover:text-white">github.com/mblrkose</a>
              <a href="https://mustafakose.netlify.app" target="_blank" rel="noopener noreferrer" className="hover:text-white">mustafakose.netlify.app</a>
            </div>
          </div>
        </div>
      </section>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-3">{t('about_projects')}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROJECTS.map((p) => (
            <a
              key={p.name}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-edge p-3 hover:border-accent/50 transition block"
            >
              <div className="font-medium text-sm">{p.name} ↗</div>
              <div className="text-xs text-white/50 mt-0.5">{p.desc}</div>
            </a>
          ))}
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="font-semibold mb-2">{t('about_source_code')}</h2>
        <div className="flex flex-col gap-1.5 text-sm">
          <a href="https://github.com/mblrkose/cine-tr" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">github.com/mblrkose/cine-tr ↗</a>
          <a href="https://github.com/falsisdev/anthology" target="_blank" rel="noopener noreferrer" className="text-white/55 hover:text-white text-xs">Kaynak adaptörleri: falsisdev/anthology ↗</a>
          <span className="text-white/40 text-xs">Katalog: TMDB · Altyazı: OpenSubtitles v3 (Stremio) + kaynak altyazıları</span>
        </div>
      </section>

      <p className="text-center text-xs text-white/30 mt-8">CineTR · {t('about_built_by')}: Mustafa Köse</p>
    </div>
  )
}
