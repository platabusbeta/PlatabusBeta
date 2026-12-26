import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buildDriveImageUrls } from '../firebase/driveBanners';
import { BannerRecord } from '../types/transit';
import { parseBannerMedia } from '../utils/bannerMedia';

interface BannerStripProps {
  banners: BannerRecord[];
}

function BannerImage({ banner }: { banner: BannerRecord }) {
  const candidates = Array.from(
    new Set([banner.imageUrl, ...buildDriveImageUrls(banner.driveFileId)].filter(Boolean))
  );
  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [banner.id, banner.imageUrl, banner.driveFileId]);

  if (failed) {
    return null;
  }

  const src = candidates[idx] ?? banner.imageUrl;

  const img = (
    <img
      src={src}
      alt={banner.altText || banner.title}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (idx < candidates.length - 1) {
          setIdx((prev) => prev + 1);
        } else {
          setFailed(true);
        }
      }}
      className="block w-full h-auto max-h-[110px] sm:max-h-[115px] md:max-h-[125px] lg:max-h-[135px] object-contain mx-auto bg-white dark:bg-[#0D1B26]"
    />
  );

  if (banner.linkUrl && /^https:\/\/.+/.test(banner.linkUrl)) {
    return (
      <a
        href={banner.linkUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${banner.title} (abrir enlace)`}
        className="group relative block w-full"
      >
        {img}
        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-[#0B1F2E]/75 backdrop-blur-xs text-white text-[11px] font-medium inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <ExternalLink className="w-3 h-3" />
          Abrir enlace
        </span>
      </a>
    );
  }

  return img;
}

export function BannerStrip({ banners }: BannerStripProps) {
  const imageBanners = banners.filter((b) => !parseBannerMedia(b).isVideo);
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeLen = imageBanners.length;
  const currentIdx = safeLen > 0 ? activeIdx % safeLen : 0;

  useEffect(() => {
    if (safeLen <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % safeLen);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [safeLen, paused]);

  if (safeLen === 0) return null;

  const current = imageBanners[currentIdx];

  return (
    <section
      aria-label="Banners informativos"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="max-w-[1480px] w-full mx-auto px-3 sm:px-6 pt-1.5"
    >
      <div className="relative w-full rounded-xl overflow-hidden bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] shadow-xs">
        <BannerImage banner={current} />

        {safeLen > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveIdx((prev) => (prev - 1 + safeLen) % safeLen)}
              aria-label="Banner anterior"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 dark:bg-[#0D1B26]/90 border border-[#E2EAEA] dark:border-[#1E3240] text-[#0B1F2E] dark:text-white shadow-sm flex items-center justify-center cursor-pointer hover:bg-white dark:hover:bg-[#172C3D] transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIdx((prev) => (prev + 1) % safeLen)}
              aria-label="Siguiente banner"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 dark:bg-[#0D1B26]/90 border border-[#E2EAEA] dark:border-[#1E3240] text-[#0B1F2E] dark:text-white shadow-sm flex items-center justify-center cursor-pointer hover:bg-white dark:hover:bg-[#172C3D] transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-1 rounded-full bg-[#0B1F2E]/55 backdrop-blur-xs flex items-center gap-1.5">
              {imageBanners.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveIdx(i)}
                  aria-label={`Ver banner ${i + 1}: ${b.title}`}
                  className={`h-1.5 rounded-full cursor-pointer transition-all ${
                    i === currentIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
