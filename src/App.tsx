import { HashRouter, Route, Routes } from 'react-router-dom'
import { useEffect } from 'react'
import { Layout } from './components/Layout'
import { HomePage } from './pages/Home'
import { SearchPage } from './pages/Search'
import { DetailPage } from './pages/Detail'
import { WatchPage } from './pages/Watch'
import { HistoryPage, MyListPage, WatchedPage } from './pages/Library'
import { SettingsPage } from './pages/Settings'
import { AboutPage } from './pages/About'
import { useStore } from './lib/store'
import { setTmdbLang } from './lib/tmdb'
import { setProxyConfig } from './sources/proxy'

export default function App() {
  const lang = useStore((s) => s.settings.lang)
  const proxyUrl = useStore((s) => s.settings.proxyUrl)
  const usePublic = useStore((s) => s.settings.usePublicProxy)

  useEffect(() => {
    setTmdbLang(lang)
    document.documentElement.lang = lang
    localStorage.setItem('cinetr:lang', lang)
  }, [lang])

  useEffect(() => {
    setProxyConfig({ workerUrl: proxyUrl.trim(), usePublic: usePublic })
  }, [proxyUrl, usePublic])

  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/title/:type/:id" element={<DetailPage />} />
          <Route path="/watch/:type/:id" element={<WatchPage />} />
          <Route path="/my-list" element={<MyListPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/watched" element={<WatchedPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Layout>
    </HashRouter>
  )
}
