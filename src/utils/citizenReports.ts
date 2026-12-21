import { CitizenReportCategory, CitizenReportRecord } from '../types/transit';

export const CITIZEN_REPORTS_STORAGE_KEY = 'platabus_citizen_reports_v1';

// Reports older than 2 hours visually expire as stale
export const REPORT_EXPIRATION_MS = 2 * 60 * 60 * 1000;

export interface CitizenReportCategoryMeta {
  id: CitizenReportCategory;
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  description: string;
  svgPath: string;
}

export const CITIZEN_REPORT_CATEGORIES: Record<
  CitizenReportCategory,
  CitizenReportCategoryMeta
> = {
  desvio: {
    id: 'desvio',
    label: 'Desvío',
    shortLabel: 'Desvío',
    color: '#EA580C',
    bgClass: 'bg-orange-50 dark:bg-orange-950/60',
    borderClass: 'border-orange-300 dark:border-orange-600',
    textClass: 'text-orange-800 dark:text-orange-200',
    description: 'Ruta desviada o calle cerrada',
    svgPath:
      '<path d="M12 2L19 9l-2 2-3-3v14h-4V8L7 11 5 9l7-7z" fill="currentColor"/>',
  },
  parada_llena: {
    id: 'parada_llena',
    label: 'Parada llena',
    shortLabel: 'Llena',
    color: '#7C3AED',
    bgClass: 'bg-violet-50 dark:bg-violet-950/60',
    borderClass: 'border-violet-300 dark:border-violet-600',
    textClass: 'text-violet-800 dark:text-violet-200',
    description: 'Mucha gente esperando unidad',
    svgPath:
      '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19c0-2.8 2.7-5 6-5s6 2.2 6 5H2zm12.5-4.7c2.9.4 5.5 2.3 5.5 4.7h-4.5c0-1.6-.4-3.1-1-4.7z" fill="currentColor"/>',
  },
  retraso: {
    id: 'retraso',
    label: 'Retraso',
    shortLabel: 'Retraso',
    color: '#D97706',
    bgClass: 'bg-amber-50 dark:bg-amber-950/60',
    borderClass: 'border-amber-300 dark:border-amber-600',
    textClass: 'text-amber-800 dark:text-amber-200',
    description: 'Camión demorado o tráfico pesado',
    svgPath:
      '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.4 3.2 2.1-1.1 1.7L11 13.5V6h2v6.4z" fill="currentColor"/>',
  },
  accidente: {
    id: 'accidente',
    label: 'Accidente',
    shortLabel: 'Accidente',
    color: '#DC2626',
    bgClass: 'bg-rose-50 dark:bg-rose-950/60',
    borderClass: 'border-rose-300 dark:border-rose-600',
    textClass: 'text-rose-800 dark:text-rose-200',
    description: 'Choque o incidente vial',
    svgPath:
      '<path d="M12 3 2 21h20L12 3zm1 14h-2v-2h2v2zm0-4h-2V9h2v4z" fill="currentColor"/>',
  },
  obra: {
    id: 'obra',
    label: 'Obra',
    shortLabel: 'Obra',
    color: '#0284C7',
    bgClass: 'bg-sky-50 dark:bg-sky-950/60',
    borderClass: 'border-sky-300 dark:border-sky-600',
    textClass: 'text-sky-800 dark:text-sky-200',
    description: 'Trabajos en vía o bacheo',
    svgPath:
      '<path d="M12 3 5 20h14L12 3zm-3.2 12 1.2-3h4l1.2 3H8.8zM3 20h18v2H3v-2z" fill="currentColor"/>',
  },
};

export const CITIZEN_REPORT_CATEGORY_LIST: CitizenReportCategoryMeta[] = [
  CITIZEN_REPORT_CATEGORIES.desvio,
  CITIZEN_REPORT_CATEGORIES.parada_llena,
  CITIZEN_REPORT_CATEGORIES.retraso,
  CITIZEN_REPORT_CATEGORIES.accidente,
  CITIZEN_REPORT_CATEGORIES.obra,
];

function isValidCategory(val: unknown): val is CitizenReportCategory {
  return (
    val === 'desvio' ||
    val === 'parada_llena' ||
    val === 'retraso' ||
    val === 'accidente' ||
    val === 'obra'
  );
}

/**
 * Loads citizen reports from localStorage (isolated layer ready to swap for Firebase/Supabase later).
 */
export function loadCitizenReports(): CitizenReportRecord[] {
  try {
    const raw = localStorage.getItem(CITIZEN_REPORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is CitizenReportRecord => {
        if (!item || typeof item !== 'object') return false;
        const r = item as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          isValidCategory(r.category) &&
          typeof r.lat === 'number' &&
          typeof r.lng === 'number' &&
          typeof r.createdAt === 'string'
        );
      })
      .map((r) => ({
        id: r.id,
        category: r.category,
        routeCode: typeof r.routeCode === 'string' && r.routeCode ? r.routeCode : null,
        note: typeof r.note === 'string' ? r.note.slice(0, 180) : '',
        lat: r.lat,
        lng: r.lng,
        createdAt: r.createdAt,
        activeVotes: Math.max(0, Number(r.activeVotes) || 0),
        resolvedVotes: Math.max(0, Number(r.resolvedVotes) || 0),
        userVote:
          r.userVote === 'active' || r.userVote === 'resolved' ? r.userVote : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveCitizenReports(reports: CitizenReportRecord[]): void {
  try {
    localStorage.setItem(CITIZEN_REPORTS_STORAGE_KEY, JSON.stringify(reports.slice(0, 50)));
  } catch {
    // Ignore storage quota or private mode issues
  }
}

export function createCitizenReport(input: {
  category: CitizenReportCategory;
  routeCode: string | null;
  note: string;
  lat: number;
  lng: number;
  now?: Date;
}): CitizenReportRecord {
  const now = input.now ?? new Date();
  return {
    id: `rep_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
    category: input.category,
    routeCode: input.routeCode || null,
    note: input.note.trim().slice(0, 180),
    lat: Number(input.lat.toFixed(6)),
    lng: Number(input.lng.toFixed(6)),
    createdAt: now.toISOString(),
    activeVotes: 1,
    resolvedVotes: 0,
    userVote: 'active',
  };
}

export function voteCitizenReport(
  reports: CitizenReportRecord[],
  reportId: string,
  nextVote: 'active' | 'resolved'
): CitizenReportRecord[] {
  return reports.map((r) => {
    if (r.id !== reportId) return r;
    if (r.userVote === nextVote) return r;

    let activeVotes = r.activeVotes;
    let resolvedVotes = r.resolvedVotes;

    if (r.userVote === 'active') activeVotes = Math.max(0, activeVotes - 1);
    if (r.userVote === 'resolved') resolvedVotes = Math.max(0, resolvedVotes - 1);

    if (nextVote === 'active') activeVotes += 1;
    else resolvedVotes += 1;

    return {
      ...r,
      activeVotes,
      resolvedVotes,
      userVote: nextVote,
    };
  });
}

export function isReportExpired(
  report: CitizenReportRecord,
  nowMs = Date.now()
): boolean {
  const createdMs = Date.parse(report.createdAt);
  const ageExpired = Number.isFinite(createdMs) && nowMs - createdMs >= REPORT_EXPIRATION_MS;
  const communityResolved = report.resolvedVotes - report.activeVotes >= 2;
  return ageExpired || communityResolved;
}

export function formatReportClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatReportAge(iso: string, nowMs = Date.now()): string {
  const createdMs = Date.parse(iso);
  if (!Number.isFinite(createdMs)) return 'Reciente';
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60000));
  if (diffMin < 1) return 'Justo ahora';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Hace ${days} d`;
}
