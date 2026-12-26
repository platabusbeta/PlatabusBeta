import { buildDriveImageUrls } from '../firebase/driveBanners';
import { BannerRecord } from '../types/transit';

export type BannerMediaKind = 'image' | 'youtube' | 'drive_video' | 'direct_video';

export interface ParsedBannerMedia {
  kind: BannerMediaKind;
  isVideo: boolean;
  posterCandidates: string[];
  embedUrl: string | null;
  videoUrl: string | null;
  displayTitle: string;
}

export interface ParsedVideoLinkResult {
  ok: true;
  kind: 'youtube' | 'drive_video' | 'direct_video';
  driveFileId: string;
  imageUrl: string;
  linkUrl: string;
  altPrefix: string;
}

export interface ParsedVideoLinkError {
  ok: false;
  error: string;
}

const YOUTUBE_PATTERNS = [
  /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
  /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
  /(?:youtube\.com\/watch\?.*v=)([a-zA-Z0-9_-]{11})/,
  /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
];

const DRIVE_FILE_PATTERNS = [
  /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{5,128})/,
  /drive\.google\.com\/open\?.*id=([a-zA-Z0-9_-]{5,128})/,
  /drive\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]{5,128})/,
];

const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i;

export function extractYouTubeId(url: string): string | null {
  for (const re of YOUTUBE_PATTERNS) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function extractDriveFileIdFromUrl(url: string): string | null {
  for (const re of DRIVE_FILE_PATTERNS) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function isExternalPseudoDriveId(driveFileId: string): boolean {
  return driveFileId.startsWith('yt_') || driveFileId.startsWith('vid_');
}

export function parseBannerMedia(banner: BannerRecord): ParsedBannerMedia {
  const cleanId = (banner.driveFileId || '').trim();
  const imgUrl = (banner.imageUrl || '').trim();
  const linkUrl = (banner.linkUrl || '').trim();
  const alt = (banner.altText || '').trim();
  const displayTitle = banner.title || alt.replace(/^\[VIDEO\]\s*/i, '') || 'Poster';

  // 1) YouTube / YouTube Shorts
  const ytIdFromDriveField = cleanId.startsWith('yt_') ? cleanId.slice(3) : null;
  const ytId =
    (ytIdFromDriveField && /^[a-zA-Z0-9_-]{11}$/.test(ytIdFromDriveField)
      ? ytIdFromDriveField
      : null) ||
    extractYouTubeId(imgUrl) ||
    extractYouTubeId(linkUrl);

  if (ytId) {
    return {
      kind: 'youtube',
      isVideo: true,
      posterCandidates: [
        `https://img.youtube.com/vi/${ytId}/oar2.jpg`,
        `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg`,
        `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      ],
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`,
      videoUrl: null,
      displayTitle,
    };
  }

  // 2) Direct MP4 / WebM / MOV HTTPS video
  if (
    cleanId.startsWith('vid_') ||
    DIRECT_VIDEO_EXT_RE.test(imgUrl) ||
    (alt.startsWith('[VIDEO]') && DIRECT_VIDEO_EXT_RE.test(linkUrl))
  ) {
    const url = DIRECT_VIDEO_EXT_RE.test(imgUrl) ? imgUrl : linkUrl || imgUrl;
    return {
      kind: 'direct_video',
      isVideo: true,
      posterCandidates: [],
      embedUrl: null,
      videoUrl: /^https:\/\/.+/.test(url) ? url : null,
      displayTitle,
    };
  }

  // 3) Google Drive uploaded video
  if (
    /drive\.google\.com\/file\/d\/[a-zA-Z0-9_-]+\/preview/.test(imgUrl) ||
    alt.startsWith('[VIDEO]')
  ) {
    const driveId =
      extractDriveFileIdFromUrl(imgUrl) ||
      (!isExternalPseudoDriveId(cleanId) ? cleanId : null);
    if (driveId) {
      return {
        kind: 'drive_video',
        isVideo: true,
        posterCandidates: [
          `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w1080`,
          `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}=w1080`,
        ],
        embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`,
        videoUrl: null,
        displayTitle,
      };
    }
  }

  // 4) Standard 9:16 poster image hosted on Google Drive (or external HTTPS URL)
  const posterCandidates = Array.from(
    new Set(
      [
        imgUrl,
        ...(!isExternalPseudoDriveId(cleanId) && cleanId
          ? buildDriveImageUrls(cleanId)
          : []),
      ].filter(Boolean)
    )
  );

  return {
    kind: 'image',
    isVideo: false,
    posterCandidates,
    embedUrl: null,
    videoUrl: null,
    displayTitle,
  };
}

export function parseVideoLinkInput(
  rawUrl: string
): ParsedVideoLinkResult | ParsedVideoLinkError {
  const clean = rawUrl.trim();
  if (!clean) {
    return { ok: false, error: 'Pega un enlace https:// de YouTube Shorts, YouTube, Google Drive o MP4.' };
  }
  if (!/^https:\/\/.+/i.test(clean)) {
    return { ok: false, error: 'El enlace debe comenzar con https://' };
  }
  if (clean.length > 500) {
    return { ok: false, error: 'El enlace es demasiado largo (máx. 500 caracteres).' };
  }

  const ytId = extractYouTubeId(clean);
  if (ytId) {
    return {
      ok: true,
      kind: 'youtube',
      driveFileId: `yt_${ytId}`,
      imageUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      linkUrl: clean,
      altPrefix: '[VIDEO] ',
    };
  }

  const driveId = extractDriveFileIdFromUrl(clean);
  if (driveId) {
    return {
      ok: true,
      kind: 'drive_video',
      driveFileId: driveId,
      imageUrl: `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`,
      linkUrl: clean,
      altPrefix: '[VIDEO] ',
    };
  }

  if (DIRECT_VIDEO_EXT_RE.test(clean)) {
    const hash = Math.abs(
      Array.from(clean).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
    )
      .toString(36)
      .slice(0, 12);
    return {
      ok: true,
      kind: 'direct_video',
      driveFileId: `vid_${hash}`,
      imageUrl: clean,
      linkUrl: clean,
      altPrefix: '[VIDEO] ',
    };
  }

  return {
    ok: false,
    error:
      'Usa un enlace de YouTube Shorts, YouTube, Google Drive o un archivo de video directo (.mp4, .webm, .mov).',
  };
}
