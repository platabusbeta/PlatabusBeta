import {
  ArrowRight,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Play,
  Plus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BannerRecord } from '../types/transit';
import { parseBannerMedia, ParsedBannerMedia } from '../utils/bannerMedia';

interface DynamicHighlightsBarProps {
  totalRoutes: number;
  totalStops: number;
  mediaItems: BannerRecord[];
  isAdmin?: boolean;
  onQuickTrip: (originCode: string, destCode: string) => void;
  onExploreAllRoutes: () => void;
  onOpenColonias: () => void;
  onOpenTutorial: () => void;
  onOpenAdminMedia?: () => void;
}

function PosterCardImage({
  media,
  className,
}: {
  media: ParsedBannerMedia;
  className: string;
}) {
  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [media.posterCandidates.join('|')]);

  const src = media.posterCandidates[idx];
  if (failed || !src) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#0F2A3B] to-[#081722] text-white/80 p-4 text-center">
        {media.isVideo ? (
          <Film className="w-8 h-8 text-teal-300" />
        ) : (
          <ImageIcon className="w-8 h-8 text-teal-300" />
        )}
        <span className="text-[11px] font-medium leading-snug line-clamp-3">
          {media.displayTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={media.displayTitle}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (idx + 1 < media.posterCandidates.length) {
          setIdx((prev) => prev + 1);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}

export function DynamicHighlightsBar({
  totalRoutes,
  totalStops,
  mediaItems,
  isAdmin = false,
  onQuickTrip,
  onExploreAllRoutes,
  onOpenColonias,
  onOpenTutorial,
  onOpenAdminMedia,
}: DynamicHighlightsBarProps) {
  const [filter, setFilter] = useState<'all' | 'posters' | 'videos'>('all');
  const [activeModalId, setActiveModalId] = useState<string | null>(null);

  const parsedItems = useMemo(
    () => mediaItems.map((banner) => ({ banner, media: parseBannerMedia(banner) })),
    [mediaItems]
  );

  const posterCount = parsedItems.filter((x) => !x.media.isVideo).length;
  const videoCount = parsedItems.filter((x) => x.media.isVideo).length;

  const visibleItems = useMemo(() => {
    if (filter === 'posters') return parsedItems.filter((x) => !x.media.isVideo);
    if (filter === 'videos') return parsedItems.filter((x) => x.media.isVideo);
    return parsedItems;
  }, [parsedItems, filter]);

  const activeEntry = useMemo(
    () => parsedItems.find((x) => x.banner.id === activeModalId) ?? null,
    [parsedItems, activeModalId]
  );

  useEffect(() => {
    if (!activeEntry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModalId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeEntry]);

  return (
    <div className="max-w-[1480px] w-full mx-auto px-3 sm:px-6 pb-8 pt-2 space-y-4">
      {/* Clean Hairline KPI Strip */}
      <div
        aria-label="Resumen de la red PlataBús"
        className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0D1B26] divide-y lg:divide-y-0 lg:divide-x divide-[#E2EAEA] dark:divide-[#1E3240] overflow-hidden"
      >
        <button
          type="button"
          onClick={onExploreAllRoutes}
          className="text-left px-3.5 sm:px-5 py-3.5 sm:py-4 hover:bg-[#F4F7F7] dark:hover:bg-[#132635]/70 transition-colors cursor-pointer group"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Rutas activas</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B1F2E] dark:text-white font-mono-num">
              {totalRoutes}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F2E] dark:group-hover:text-white inline-flex items-center gap-0.5 transition-colors">
              Explorar <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenColonias}
          className="text-left px-3.5 sm:px-5 py-3.5 sm:py-4 hover:bg-[#F4F7F7] dark:hover:bg-[#132635]/70 transition-colors cursor-pointer group"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Paradas mapeadas</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B1F2E] dark:text-white font-mono-num">
              {totalStops.toLocaleString('es-MX')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F2E] dark:group-hover:text-white inline-flex items-center gap-0.5 transition-colors">
              Colonias <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onQuickTrip('TERM-HG', 'TERM-GPE')}
          className="text-left px-3.5 sm:px-5 py-3.5 sm:py-4 hover:bg-[#F4F7F7] dark:hover:bg-[#132635]/70 transition-colors cursor-pointer group"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Terminales principales</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B1F2E] dark:text-white font-mono-num">
              2
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F2E] dark:group-hover:text-white inline-flex items-center gap-0.5 transition-colors">
              Trazar <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenTutorial}
          className="text-left px-3.5 sm:px-5 py-3.5 sm:py-4 hover:bg-[#F4F7F7] dark:hover:bg-[#132635]/70 transition-colors cursor-pointer group"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Costo del servicio</div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-400 font-mono-num">
              $0 MXN
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F2E] dark:group-hover:text-white inline-flex items-center gap-0.5 transition-colors">
              Guía <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </button>
      </div>

      {/* Vertical 9:16 Posters & Videos Gallery */}
      <section
        aria-label="Posters verticales 9:16 y videos"
        className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl bg-white dark:bg-[#0D1B26] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#0B1F2E] dark:text-white">
              Posters y videos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Avisos visuales en formato vertical (9:16) y videos informativos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {posterCount > 0 && videoCount > 0 && (
              <div className="inline-flex items-center gap-1 bg-[#F4F7F7] dark:bg-[#10202D] p-1 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240]">
                {(
                  [
                    ['all', `Todos (${parsedItems.length})`],
                    ['posters', `Posters (${posterCount})`],
                    ['videos', `Videos (${videoCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      filter === key
                        ? 'bg-[#00736B] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F2E] dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {isAdmin && onOpenAdminMedia && (
              <button
                type="button"
                onClick={onOpenAdminMedia}
                className="px-3 py-1.5 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar poster o video
              </button>
            )}
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CFDCDC] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#0A1721] px-4 py-8 text-center space-y-2">
            <div className="inline-flex items-center justify-center gap-2 text-slate-400 dark:text-slate-500">
              <ImageIcon className="w-5 h-5" />
              <Film className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-[#0B1F2E] dark:text-slate-200">
              Aún no hay posters 9:16 ni videos publicados.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAdmin
                ? 'Sube tus posters verticales o pega enlaces de YouTube Shorts, Drive o MP4 desde el panel de Admin.'
                : 'Próximamente encontrarás aquí carteles verticales y videos informativos del servicio.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {visibleItems.map(({ banner, media }) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => setActiveModalId(banner.id)}
                className="group relative w-full aspect-[9/16] rounded-2xl overflow-hidden border border-[#E2EAEA] dark:border-[#1E3240] bg-[#0B1F2E] text-left cursor-pointer shadow-xs hover:shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00736B]"
              >
                <PosterCardImage
                  media={media}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />

                {media.isVideo && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
                    <span className="w-12 h-12 rounded-full bg-white/95 text-[#0B1F2E] shadow-lg flex items-center justify-center transition-transform group-hover:scale-105">
                      <Play className="w-5 h-5 fill-[#0B1F2E] ml-0.5" />
                    </span>
                  </div>
                )}

                <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-xs text-[10px] font-bold text-white inline-flex items-center gap-1">
                  {media.isVideo ? (
                    <>
                      <Film className="w-3 h-3" />
                      Video
                    </>
                  ) : (
                    '9:16'
                  )}
                </div>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 pt-10">
                  <div className="text-xs font-semibold text-white leading-snug line-clamp-2">
                    {media.displayTitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lightbox Modal for full-size 9:16 poster or video playback */}
      {activeEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeEntry.media.displayTitle}
          onClick={() => setActiveModalId(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs p-4 flex flex-col items-center justify-center gap-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[380px] aspect-[9/16] max-h-[82vh] rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl flex items-center justify-center"
          >
            {activeEntry.media.kind === 'direct_video' && activeEntry.media.videoUrl ? (
              <video
                src={activeEntry.media.videoUrl}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : activeEntry.media.isVideo && activeEntry.media.embedUrl ? (
              <iframe
                src={activeEntry.media.embedUrl}
                title={activeEntry.media.displayTitle}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                className="w-full h-full border-0 bg-black"
              />
            ) : (
              <PosterCardImage
                media={activeEntry.media}
                className="w-full h-full object-contain bg-black"
              />
            )}

            <button
              type="button"
              onClick={() => setActiveModalId(null)}
              aria-label="Cerrar vista"
              className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] flex items-center justify-between gap-2 text-white px-1"
          >
            <div className="text-sm font-semibold truncate">
              {activeEntry.media.displayTitle}
            </div>
            {activeEntry.banner.linkUrl && /^https:\/\/.+/.test(activeEntry.banner.linkUrl) && (
              <a
                href={activeEntry.banner.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 px-3 py-1.5 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                Abrir enlace
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
