/** Settings.tsx — dil, TMDB anahtari, proxy, altyazi, kaynaklar, veri yonetimi. */
import { useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { translate } from '../lib/i18n'
import { REGISTRY } from '../sources'

export function SettingsPage() {
  const lang = useStore((s) => s.settings.lang)
  const settings = useStore((s) => s.settings)
  const updateSettings = useStore((s) => s.updateSettings)
  const toggleProvider = useStore((s) => s.toggleProvider)
  const setAllProviders = useStore((s) => s.setAllProviders)
  const importData = useStore((s) => s.importData)
  const resetAll = useStore((s) => s.resetAll)
  const t = (k: string, v?: Record<string, string | number>) => translate(lang, k, v)

  const [tmdb, setTmdb] = useState(settings.tmdbKey)
  const [proxy, setProxy] = useState(settings.proxyUrl)
  const [saved, setSaved] = useState(false)
  const [providerQuery, setProviderQuery] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const save = () => {
    updateSettings({ tmdbKey: tmdb.trim(), proxyUrl: proxy.trim() })
    // tmdb anahtari ayrica tmdb.ts'in okudugu localStorage anahtarina yazilir
    localStorage.setItem('cinetr:tmdb_key', tmdb.trim())
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1800)
  }

  const exportData = () => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      watchlist: useStore.getState().watchlist,
      history: useStore.getState().history,
      watched: useStore.getState().watched,
      searchHistory: useStore.getState().searchHistory,
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `cinetr-yedek-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const onImportFile = async (file: File) => {
    try {
      const text = await file.text()
      const data = JSON.parse(text) as Record<string, unknown>
      importData(data)
      if (typeof (data.settings as Record<string, unknown> | undefined)?.tmdbKey === 'string') {
        localStorage.setItem('cinetr:tmdb_key', String((data.settings as Record<string, unknown>).tmdbKey))
      }
      window.location.reload()
    } catch {
      alert('Gecersiz yedek dosyasi')
    }
  }

  const providers = REGISTRY.filter((p) =>
    !providerQuery.trim() || p.name.toLowerCase().includes(providerQuery.trim().toLowerCase()) || p.id.includes(providerQuery.trim().toLowerCase()),
  )

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 fade-in">
      <h1 className="text-2xl font-bold mb-6">{t('settings_title')}</h1>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-3">{t('settings_language')}</h2>
        <div className="flex gap-2">
          {(['tr', 'en'] as const).map((l) => (
            <button
              key={l}
              onClick={() => updateSettings({ lang: l })}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${settings.lang === l ? 'bg-accent text-white' : 'bg-white/8 text-white/65'}`}
            >
              {l === 'tr' ? 'Türkçe' : 'English'}
            </button>
          ))}
        </div>
      </section>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-1">{t('settings_tmdb')}</h2>
        <p className="text-xs text-white/45 mb-3">{t('settings_tmdb_hint')}</p>
        <input
          value={tmdb}
          onChange={(e) => setTmdb(e.target.value)}
          placeholder={t('tmdb_key_placeholder')}
          className="input font-mono text-xs"
          spellCheck={false}
        />
        <p className="text-[11px] text-white/35 mt-2">themoviedb.org → Preferences → API → Create API key (v3 auth)</p>
      </section>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-1">{t('settings_proxy')}</h2>
        <p className="text-xs text-white/45 mb-3">{t('settings_proxy_hint')}</p>
        <input
          value={proxy}
          onChange={(e) => setProxy(e.target.value)}
          placeholder="https://cinetr-proxy.xxxx.workers.dev"
          className="input font-mono text-xs mb-3"
          spellCheck={false}
        />
        <label className="flex items-center gap-2 text-sm text-white/75">
          <input
            type="checkbox"
            checked={settings.usePublicProxy}
            onChange={(e) => updateSettings({ usePublicProxy: e.target.checked })}
            className="accent-rose-500 h-4 w-4"
          />
          {t('settings_public_proxy')}
        </label>
      </section>

      <section className="card-surface p-5 mb-4">
        <h2 className="font-semibold mb-3">{t('settings_sub_lang')}</h2>
        <div className="flex gap-2">
          {(['auto', 'tr', 'en'] as const).map((l) => (
            <button
              key={l}
              onClick={() => updateSettings({ subtitleLang: l })}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${settings.subtitleLang === l ? 'bg-accent text-white' : 'bg-white/8 text-white/65'}`}
            >
              {l === 'auto' ? t('settings_sub_lang_auto') : l === 'tr' ? 'Türkçe' : 'English'}
            </button>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-3 mb-8">
        <button onClick={save} className="btn-primary px-6">{t('settings_save')}</button>
        {saved && <span className="text-emerald-400 text-sm">{t('settings_saved')}</span>}
      </div>

      <section className="card-surface p-5 mb-4">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h2 className="font-semibold">{t('settings_sources')} <span className="text-white/40 font-normal text-sm">({settings.orderedEnabled.length}/{REGISTRY.length})</span></h2>
          <div className="flex gap-2">
            <button onClick={() => setAllProviders(true)} className="btn-ghost text-[11px] py-1 px-2">{t('select_all')}</button>
            <button onClick={() => setAllProviders(false)} className="btn-ghost text-[11px] py-1 px-2">{t('select_none')}</button>
          </div>
        </div>
        <p className="text-xs text-white/45 mb-3">{t('settings_sources_hint')}</p>
        <input
          value={providerQuery}
          onChange={(e) => setProviderQuery(e.target.value)}
          placeholder="Kaynak ara…"
          className="input text-xs py-2 mb-3"
        />
        <div className="grid gap-1.5 sm:grid-cols-2 max-h-[360px] overflow-auto pr-1">
          {providers.map((p) => {
            const on = settings.orderedEnabled.includes(p.id)
            return (
              <label
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer text-sm transition ${on ? 'border-accent/40 bg-accent/5' : 'border-edge hover:border-white/25'}`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input type="checkbox" checked={on} onChange={() => toggleProvider(p.id)} className="accent-rose-500 h-4 w-4 shrink-0" />
                  <span className="truncate font-medium">{p.name}</span>
                </span>
                <span className="text-[10px] text-white/35 shrink-0">{p.types.join('·')}</span>
              </label>
            )
          })}
        </div>
      </section>

      <section className="card-surface p-5">
        <h2 className="font-semibold mb-1">{t('settings_data')}</h2>
        <p className="text-xs text-white/45 mb-3">{t('settings_data_hint')}</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportData} className="btn-ghost text-xs">⬇ {t('settings_export')}</button>
          <button onClick={() => fileRef.current?.click()} className="btn-ghost text-xs">⬆ {t('settings_import')}</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile(f) }}
          />
          <button
            onClick={() => { if (confirm(t('settings_reset_confirm'))) { resetAll(); localStorage.removeItem('cinetr:tmdb_key'); window.location.reload() } }}
            className="rounded-xl px-4 py-2 text-xs font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
          >
            {t('settings_reset')}
          </button>
        </div>
      </section>
    </div>
  )
}
