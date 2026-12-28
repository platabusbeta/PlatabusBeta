import { motion } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  MapPin,
  Play,
  Plus,
  Route as RouteIcon,
  TicketCheck,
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
      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-slate-800 to-slate-950 text-white/80 p-4 text-center">
        {media.isVideo ? (
          <Film className="w-8 h-8 text-emerald-400" />
        ) : (
          <ImageIcon className="w-8 h-8 text-emerald-400" />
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
    <div className="space-y-6">
      {/* Playful Bento KPI Strip */}
      <div
        aria-label="Resumen de la red PlataBús"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4"
      >
        <motion.button
          type="button"
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          onClick={onExploreAllRoutes}
          className="surface-card rounded-[1.25rem] sm:rounded-[1.5rem] text-left p-3.5 sm:p-5 cursor-pointer group min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#00B894] to-[#00CEC9] text-white inline-flex items-center justify-center shadow-md shadow-emerald-500/25 transition-transform group-hover:rotate-6 group-hover:scale-110 shrink-0">
              <RouteIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold text-[#00B894] dark:text-teal-300 inline-flex items-center gap-0.5 shrink-0">
              Explorar <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white font-mono-num leading-none">
            {totalRoutes}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 truncate">Rutas activas</div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          onClick={onOpenColonias}
          className="surface-card rounded-[1.25rem] sm:rounded-[1.5rem] text-left p-3.5 sm:p-5 cursor-pointer group min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#EC4899] to-fuchsia-500 text-white inline-flex items-center justify-center shadow-md shadow-pink-500/25 transition-transform group-hover:-rotate-6 group-hover:scale-110 shrink-0">
              <MapPin className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold text-[#EC4899] dark:text-pink-400 inline-flex items-center gap-0.5 shrink-0">
              Colonias <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white font-mono-num leading-none">
            {totalStops.toLocaleString('es-MX')}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 truncate">Paradas mapeadas</div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          onClick={() => onQuickTrip('TERM-HG', 'TERM-GPE')}
          className="surface-card rounded-[1.25rem] sm:rounded-[1.5rem] text-left p-3.5 sm:p-5 cursor-pointer group min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#2563EB] to-sky-500 text-white inline-flex items-center justify-center shadow-md shadow-blue-500/25 transition-transform group-hover:rotate-6 group-hover:scale-110 shrink-0">
              <Building2 className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold text-[#2563EB] dark:text-sky-400 inline-flex items-center gap-0.5 shrink-0">
              Trazar <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white font-mono-num leading-none">
            2
          </div>
          <div className="mt-1 text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 truncate">Terminales principales</div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          onClick={onOpenTutorial}
          className="rounded-[1.25rem] sm:rounded-[1.5rem] text-left p-3.5 sm:p-5 bg-gradient-to-br from-[#FACC15] via-amber-300 to-yellow-300 border-2 border-[#0F172A] shadow-[4px_4px_0px_#0F172A] cursor-pointer group min-w-0"
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#0F172A] text-[#FACC15] inline-flex items-center justify-center shadow-sm transition-transform group-hover:-rotate-6 group-hover:scale-110 shrink-0">
              <TicketCheck className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold text-[#0F172A] inline-flex items-center gap-0.5 shrink-0">
              Guía <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
          <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-[#0F172A] font-mono-num leading-none whitespace-nowrap">
            $0 MXN
          </div>
          <div className="mt-1 text-[11px] sm:text-xs font-extrabold text-[#0F172A]/80 truncate">Servicio gratuito</div>
        </motion.button>
      </div>

      {/* Vertical 9:16 Posters & Videos Gallery */}
      <section
        aria-label="Posters verticales 9:16 y videos"
        className="surface-card rounded-[2rem] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
              Posters y videos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
              Avisos visuales en formato vertical (9:16) y videos informativos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {posterCount > 0 && videoCount > 0 && (
              <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/90 border-2 border-slate-900/10 dark:border-slate-700 p-1 rounded-full">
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
                    className={`relative px-3.5 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                      filter === key
                        ? 'text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {filter === key && (
                      <motion.span
                        layoutId="mediaFilter"
                        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                        className="absolute inset-0 rounded-full bg-gradient-to-r from-[#EC4899] to-fuchsia-500 border-b-2 border-pink-800 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                ))}
              </div>
            )}
            {isAdmin && onOpenAdminMedia && (
              <button
                type="button"
                onClick={onOpenAdminMedia}
                className="btn-3d h-10 px-4 rounded-full bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-4 border-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-md shadow-emerald-500/25"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar poster o video
              </button>
            )}
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-10 text-center space-y-2">
            <div className="inline-flex items-center justify-center gap-2 text-[#00B894]">
              <ImageIcon className="w-6 h-6" />
              <Film className="w-6 h-6" />
            </div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-200">
              Aún no hay posters 9:16 ni videos publicados.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isAdmin
                ? 'Sube tus posters verticales o pega enlaces de YouTube Shorts, Drive o MP4 desde el panel de Admin.'
                : 'Próximamente encontrarás aquí carteles verticales y videos informativos del servicio.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {visibleItems.map(({ banner, media }) => (
              <motion.button
                key={banner.id}
                type="button"
                whileHover={{ y: -6, scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                onClick={() => setActiveModalId(banner.id)}
                className="group relative w-full aspect-[9/16] rounded-[1.5rem] overflow-hidden border-2 border-slate-900/15 dark:border-slate-700 bg-slate-900 text-left cursor-pointer shadow-md hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B894]"
              >
                <PosterCardImage
                  media={media}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                />

                {media.isVideo && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
                    <span className="w-13 h-13 rounded-full bg-[#FACC15] text-[#0F172A] border-2 border-[#0F172A] shadow-xl flex items-center justify-center transition-transform group-hover:scale-110">
                      <Play className="w-5 h-5 fill-[#0F172A] ml-0.5" />
                    </span>
                  </div>
                )}

                <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#0F172A]/80 backdrop-blur-md border border-white/20 text-[10px] font-extrabold text-white inline-flex items-center gap-1">
                  {media.isVideo ? (
                    <>
                      <Film className="w-3 h-3 text-[#FACC15]" />
                      Video
                    </>
                  ) : (
                    '9:16'
                  )}
                </div>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-3.5 pt-10">
                  <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                    {media.displayTitle}
                  </div>
                </div>
              </motion.button>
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
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md p-4 flex flex-col items-center justify-center gap-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[380px] aspect-[9/16] max-h-[82vh] rounded-3xl overflow-hidden bg-black border border-white/15 shadow-2xl flex items-center justify-center"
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
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center cursor-pointer transition-colors"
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
                className="shrink-0 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-1 transition-all"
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
