/** MediaCard.tsx — poster kartı + yatay kaydırma rafı. */
import { Link } from 'react-router-dom'
import { memo } from 'react'
import type { TmdbItem } from '../lib/tmdb'

export const MediaCard = memo(function MediaCard({ item, progressPct }: { item: TmdbItem; progressPct?: number }) {
  return (
    <Link
      to={`/title/${item.media_type}/${item.id}`}
      className="group block w-[150px] sm:w-[176px] shrink-0"
    >
      <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-panel border border-edge group-hover:border-accent/60 transition shadow-lg shadow-black/40">
        {item.poster ? (
          <img
            src={item.poster}
            alt={item.title}
            loading="lazy"
            width={320}
            height={480}
            className="h-full w-full object-cover group-hover:scale-[1.04] transition duration-300"
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-white/30 text-xs px-3 text-center">{item.title}</div>
        )}
        {item.rating > 0 && (
          <span className="absolute top-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-gold">
            ★ {item.rating.toFixed(1)}
          </span>
        )}
        <span className="absolute top-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white/80">
          {item.media_type === 'tv' ? 'Dizi' : 'Film'}
        </span>
        {typeof progressPct === 'number' && progressPct > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, progressPct)}%` }} />
          </div>
        )}
      </div>
      <div className="mt-2 px-0.5">
        <div className="text-sm font-medium leading-snug line-clamp-1 group-hover:text-accent transition">{item.title}</div>
        <div className="text-xs text-white/45">{item.year || '—'}</div>
      </div>
    </Link>
  )
})

export function Rail({ title, items, progress }: { title: string; items: TmdbItem[]; progress?: (item: TmdbItem) => number | undefined }) {
  if (!items.length) return null
  return (
    <section className="mb-9">
      <div className="flex items-baseline justify-between mb-3 px-4 sm:px-6">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight">{title}</h2>
        <span className="text-[11px] text-white/35">{items.length}</span>
      </div>
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 sm:px-6 pb-1">
        {items.map((it) => (
          <MediaCard key={`${it.media_type}-${it.id}`} item={it} progressPct={progress?.(it)} />
        ))}
      </div>
    </section>
  )
}
