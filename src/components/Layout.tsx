/** Layout.tsx — ust bar, sol navigasyon, mobil alt bar. */
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { translate } from '../lib/i18n'

const NAV = [
  { to: '/', key: 'nav_home', icon: '⌂' },
  { to: '/search', key: 'nav_search', icon: '⌕' },
  { to: '/my-list', key: 'nav_mylist', icon: '♡' },
  { to: '/history', key: 'nav_history', icon: '◷' },
  { to: '/watched', key: 'nav_watched', icon: '✓' },
]

export function Layout({ children }: { children: ReactNode }) {
  const lang = useStore((s) => s.settings.lang)
  const setLang = useStore((s) => s.setLang)
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v)
  const navigate = useNavigate()
  const location = useLocation()
  const [q, setQ] = useState('')
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => { setQ('') }, [location.pathname])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
  }

  return (
    <div className="min-h-full flex flex-col">
      <header className={`sticky top-0 z-40 transition-colors ${scrolled ? 'bg-ink/95 backdrop-blur border-b border-edge' : 'bg-gradient-to-b from-black/80 to-transparent'}`}>
        <div className="mx-auto max-w-[1500px] px-4 sm:px-6 h-16 flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white font-black">C</span>
            <span className="text-lg font-extrabold tracking-tight hidden sm:inline">{t('appName')}</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1 text-sm">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-lg transition ${isActive ? 'bg-white/12 text-white' : 'text-white/65 hover:text-white hover:bg-white/5'}`
                }
              >
                {t(n.key)}
              </NavLink>
            ))}
          </nav>

          <form onSubmit={submit} className="ml-auto flex-1 max-w-md">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('search_placeholder')}
              className="input py-2 rounded-full bg-white/8 border-white/10"
              aria-label={t('search_placeholder')}
            />
          </form>

          <button
            onClick={() => setLang(lang === 'tr' ? 'en' : 'tr')}
            className="rounded-lg border border-edge px-2.5 py-1.5 text-xs font-semibold text-white/75 hover:text-white hover:border-white/30"
            title="Dil / Language"
          >
            {lang === 'tr' ? 'TR' : 'EN'}
          </button>
          <Link to="/settings" className="text-white/70 hover:text-white text-lg" title={t('nav_settings')} aria-label={t('nav_settings')}>⚙</Link>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-edge mt-12">
        <div className="mx-auto max-w-[1500px] px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/45">
          <span>© {new Date().getFullYear()} {t('appName')} — {t('tagline')}</span>
          <div className="flex items-center gap-4">
            <Link to="/about" className="hover:text-white">{t('nav_about')}</Link>
            <Link to="/settings" className="hover:text-white">{t('nav_settings')}</Link>
            <a href="https://github.com/mblrkose" target="_blank" rel="noopener noreferrer" className="hover:text-white">GitHub</a>
          </div>
        </div>
      </footer>

      {/* mobil alt bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-ink/95 backdrop-blur border-t border-edge flex">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[10px] ${isActive ? 'text-accent' : 'text-white/55'}`
            }
          >
            <span className="text-base leading-none">{n.icon}</span>
            {t(n.key)}
          </NavLink>
        ))}
      </nav>
      <div className="md:hidden h-14" />
    </div>
  )
}
