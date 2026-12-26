import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BellPlus,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ROUTE_BY_CODE, ROUTE_CATALOG } from '../data/platabusNetwork';
import { getDriveAccessToken } from '../firebase/config';
import {
  buildDriveImageUrls,
  deleteBannerFromDrive,
  DriveAuthError,
  uploadBannerToDrive,
} from '../firebase/driveBanners';
import {
  applyBulkFrequencyPreset,
  createAnnouncement,
  createBannerRecord,
  deleteAnnouncement,
  deleteBannerRecord,
  deleteCorridaOverride,
  deleteSuggestion,
  normalizeDelayedCorridas,
  resolveAllActiveAnnouncements,
  saveCorrida,
  syncCatalogCorridas,
  toggleAnnouncementActive,
  updateAnnouncement,
  updateBannerRecord,
  updateSuggestionStatus,
} from '../firebase/transitService';
import {
  AnnouncementRecord,
  AnnouncementSeverity,
  BannerRecord,
  CorridaRecord,
  CorridaStatus,
  SiteViewStats,
  SuggestionCategory,
  SuggestionRecord,
  SuggestionStatus,
} from '../types/transit';
import {
  ANNOUNCEMENT_TEMPLATES,
  AnnouncementTemplate,
  filterAdminSuggestions,
  FrequencyPresetMode,
  suggestionToAnnouncementDraft,
} from '../utils/adminHelpers';
import {
  filterCatalogRoutes,
  MAX_AFFECTED_ROUTES,
  RouteBatchPreset,
  RouteFilterGroup,
  selectRoutesByPreset,
  toggleRouteSelection,
} from '../utils/routeSelection';
import {
  isExternalPseudoDriveId,
  parseBannerMedia,
  parseVideoLinkInput,
} from '../utils/bannerMedia';
import { normalizeText } from '../utils/routing';

interface AdminPanelProps {
  user: User | null;
  isAdmin: boolean;
  liveCorridas: Record<string, CorridaRecord>;
  announcements: AnnouncementRecord[];
  banners: BannerRecord[];
  suggestions: SuggestionRecord[];
  siteViewStats: SiteViewStats | null;
  siteViewError?: string | null;
  announcementsError?: string | null;
  onRefreshSiteViews?: () => Promise<void>;
  onRefreshAnnouncements?: () => Promise<void>;
  onSignInGoogle: () => Promise<void>;
  onConnectGoogleDrive?: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToPublic?: () => void;
}

type AdminSection = 'resumen' | 'corrida' | 'avisos' | 'banners' | 'sugerencias';

const STATUS_META: Record<
  CorridaStatus,
  { label: string; badgeCls: string; activeBtnCls: string }
> = {
  normal: {
    label: 'Normal',
    badgeCls:
      'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700',
    activeBtnCls: 'bg-emerald-700 text-white border-emerald-700',
  },
  demora: {
    label: 'Demora',
    badgeCls:
      'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-700',
    activeBtnCls: 'bg-amber-600 text-white border-amber-600',
  },
  desvio: {
    label: 'Desvío',
    badgeCls:
      'bg-orange-50 dark:bg-orange-950/70 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-700',
    activeBtnCls: 'bg-orange-600 text-white border-orange-600',
  },
  suspendida: {
    label: 'Suspendida',
    badgeCls:
      'bg-rose-50 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-700',
    activeBtnCls: 'bg-rose-700 text-white border-rose-700',
  },
};

const SUGGESTION_STATUS_META: Record<
  SuggestionStatus,
  { label: string; cls: string }
> = {
  pendiente: {
    label: 'Pendiente',
    cls: 'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-700',
  },
  en_revision: {
    label: 'En revisión',
    cls: 'bg-sky-50 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-700',
  },
  implementada: {
    label: 'Implementada',
    cls: 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700',
  },
  descartada: {
    label: 'Descartada',
    cls: 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-600 dark:text-slate-300 border-[#E2EAEA] dark:border-[#1E3240]',
  },
};

const SUGGESTION_CAT_LABEL: Record<string, string> = {
  rutas: 'Rutas y paradas',
  mapa: 'Mapa y símbolos',
  datos: 'Colonias y horarios',
  funcion: 'Nueva función',
  otro: 'Otro',
};

const CORRIDA_NOTE_PRESETS = [
  ['Operación normal', 'Operación regular conforme a horario programado.'],
  ['Hora pico', 'Refuerzo de unidades por alta demanda en hora pico.'],
  ['Tráfico lento', 'Circulación lenta en vialidad principal; posible espera adicional.'],
  ['Desvío por obra', 'Desvío temporal por obra vial; consultar paraderos alternos.'],
] as const;

type BannerFeedbackState = {
  type: 'ok' | 'warn' | 'err';
  text: string;
  driveFileId?: string;
  needsDriveAuth?: boolean;
};

function normalizeBannerLinkUrl(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (/^http:\/\//i.test(trimmed)) {
    return {
      ok: false,
      error: 'El enlace opcional debe usar https:// (no http://).',
    };
  }
  const candidate = /^https:\/\//i.test(trimmed)
    ? trimmed
    : !/\s/.test(trimmed) && trimmed.includes('.')
      ? `https://${trimmed}`
      : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'El enlace opcional debe comenzar con https://.' };
    }
    if (candidate.length > 500) {
      return { ok: false, error: 'El enlace no puede superar 500 caracteres.' };
    }
    return { ok: true, value: candidate };
  } catch {
    return {
      ok: false,
      error: 'El enlace opcional no es válido. Ejemplo: https://ejemplo.com',
    };
  }
}

function formatDrivePopupError(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code ?? '');
    if (code === 'auth/popup-blocked') {
      return 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Se cerró la ventana de Google antes de completar el permiso de Drive.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'Este dominio no está autorizado en Firebase Authentication para iniciar sesión con Google.';
    }
  }
  return err instanceof Error ? err.message : 'No se pudo conectar con Google Drive.';
}

function AdminBannerThumb({ banner }: { banner: BannerRecord }) {
  const candidates = useMemo(() => {
    const fallbacks = banner.driveFileId ? buildDriveImageUrls(banner.driveFileId) : [];
    const list = [banner.imageUrl, ...fallbacks].filter(
      (url): url is string => Boolean(url && url.startsWith('https://'))
    );
    return Array.from(new Set(list));
  }, [banner.imageUrl, banner.driveFileId]);

  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [candidates]);

  const currentSrc = candidates[idx];
  const media = parseBannerMedia(banner);

  if (media.isVideo && (failed || !currentSrc || media.kind === 'direct_video')) {
    return (
      <div className="rounded-xl overflow-hidden border border-[#E2EAEA] dark:border-[#1E3240] bg-[#0B1F2E] text-white px-3 py-4 flex items-center justify-center gap-2 text-xs font-semibold">
        <span className="px-2 py-0.5 rounded bg-teal-600 text-[10px] font-bold">VIDEO 9:16</span>
        <span className="truncate">{media.displayTitle}</span>
      </div>
    );
  }

  if (failed || !currentSrc) {
    return (
      <div className="rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-3 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
        <div className="font-semibold">
          Imagen no accesible públicamente desde Google Drive.
        </div>
        <div>
          Ábrela en Drive y cambia el acceso a &ldquo;Cualquier persona con el enlace&rdquo; (Lector) para que sea visible aquí y en el sitio público.
        </div>
        {banner.driveFileId && !isExternalPseudoDriveId(banner.driveFileId) && (
          <a
            href={`https://drive.google.com/file/d/${encodeURIComponent(banner.driveFileId)}/view`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            Abrir en Google Drive
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#E2EAEA] dark:border-[#1E3240] bg-[#0B1F2E] w-[96px] aspect-[9/16] mx-auto">
      <img
        src={media.posterCandidates[idx] ?? currentSrc}
        alt={banner.altText || banner.title}
        referrerPolicy="no-referrer"
        onError={() => {
          if (idx + 1 < candidates.length) {
            setIdx((prev) => prev + 1);
          } else {
            setFailed(true);
          }
        }}
        className="block w-full h-full object-cover"
      />
      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white">
        {media.isVideo ? 'VIDEO' : '9:16'}
      </span>
    </div>
  );
}

export function AdminPanel({
  user,
  isAdmin,
  liveCorridas,
  announcements,
  banners,
  suggestions,
  siteViewStats,
  siteViewError,
  announcementsError,
  onRefreshSiteViews,
  onRefreshAnnouncements,
  onSignInGoogle,
  onConnectGoogleDrive,
  onSignOut,
  onBackToPublic,
}: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('resumen');
  const [refreshingViews, setRefreshingViews] = useState(false);
  const [refreshingAlerts, setRefreshingAlerts] = useState(false);

  // Resumen & Red state
  const [routeSearch, setRouteSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<RouteFilterGroup>('all');
  const [statusFilter, setStatusFilter] = useState<
    'todas' | 'incidencia' | 'normal' | 'sin_registro'
  >('todas');
  const [busyBatch, setBusyBatch] = useState(false);

  // Corrida editor state
  const [selectedRouteCode, setSelectedRouteCode] = useState<string>('TR1');
  const [routeNameInput, setRouteNameInput] = useState<string>('');
  const [freqMin, setFreqMin] = useState<number>(8);
  const [firstRun, setFirstRun] = useState<string>('05:30');
  const [lastRun, setLastRun] = useState<string>('22:45');
  const [status, setStatus] = useState<CorridaStatus>('normal');
  const [note, setNote] = useState<string>('');
  const [savingCorrida, setSavingCorrida] = useState(false);
  const [confirmResetCode, setConfirmResetCode] = useState<string | null>(null);

  // Announcements editor state
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertSeverity, setAlertSeverity] = useState<AnnouncementSeverity>('demora');
  const [alertWaitMin, setAlertWaitMin] = useState<number>(20);
  const [alertColonia, setAlertColonia] = useState('');
  const [alertRoutes, setAlertRoutes] = useState<string[]>(['TR1']);
  const [alertRouteFilter, setAlertRouteFilter] = useState('');
  const [alertActive, setAlertActive] = useState<boolean>(true);
  const [publishingAlert, setPublishingAlert] = useState(false);
  const [alertFilter, setAlertFilter] = useState<'todos' | 'visibles' | 'resueltos'>('todos');
  const [alertSearch, setAlertSearch] = useState('');
  const [confirmDeleteAlertId, setConfirmDeleteAlertId] = useState<string | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);

  // Suggestions triage state
  const [sugFilter, setSugFilter] = useState<SuggestionStatus | 'todas'>('todas');
  const [sugCatFilter, setSugCatFilter] = useState<SuggestionCategory | 'todas'>('todas');
  const [sugSearch, setSugSearch] = useState('');
  const [sugNotesDraft, setSugNotesDraft] = useState<Record<string, string>>({});
  const [confirmDeleteSugId, setConfirmDeleteSugId] = useState<string | null>(null);

  // Banners / 9:16 Posters & Videos state
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);
  const [bannerMode, setBannerMode] = useState<'drive' | 'video_link'>('drive');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerAltText, setBannerAltText] = useState('');
  const [bannerLinkUrl, setBannerLinkUrl] = useState('');
  const [bannerVideoUrl, setBannerVideoUrl] = useState('');
  const [bannerOrder, setBannerOrder] = useState<number>(0);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerUploadStep, setBannerUploadStep] = useState<string | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<BannerFeedbackState | null>(null);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getDriveAccessToken())
  );
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [editBannerTitle, setEditBannerTitle] = useState('');
  const [editBannerLink, setEditBannerLink] = useState('');
  const [confirmDeleteBannerId, setConfirmDeleteBannerId] = useState<string | null>(null);
  const [deletingBannerId, setDeletingBannerId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDriveConnected(Boolean(getDriveAccessToken()));
  }, [user, section]);

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
      }
    };
  }, [bannerPreviewUrl]);

  useEffect(() => {
    const meta = ROUTE_BY_CODE[selectedRouteCode];
    const live = liveCorridas[selectedRouteCode];
    if (!meta) return;
    setRouteNameInput(live?.routeName || meta.name);
    setFreqMin(live?.frequencyMinutes ?? meta.defaultFrequencyMin);
    setFirstRun(live?.firstRun ?? meta.firstRun);
    setLastRun(live?.lastRun ?? meta.lastRun);
    setStatus(live?.status ?? 'normal');
    setNote(live?.note ?? '');
    setConfirmResetCode(null);
  }, [selectedRouteCode, liveCorridas]);

  const stats = useMemo(() => {
    const liveKeys = new Set(Object.keys(liveCorridas).filter((k) => Boolean(ROUTE_BY_CODE[k])));
    const delayedCount = ROUTE_CATALOG.filter((r) => {
      const st = liveCorridas[r.code]?.status ?? 'normal';
      return st !== 'normal';
    }).length;
    const activeAlertsCount = announcements.filter((a) => a.active).length;
    const pendingSuggestionsCount = suggestions.filter((s) => s.status === 'pendiente').length;
    const totalFreq = ROUTE_CATALOG.reduce((acc, r) => {
      return acc + (liveCorridas[r.code]?.frequencyMinutes ?? r.defaultFrequencyMin);
    }, 0);
    return {
      totalRoutes: ROUTE_CATALOG.length,
      syncedCount: liveKeys.size,
      missingCount: Math.max(0, ROUTE_CATALOG.length - liveKeys.size),
      delayedCount,
      activeAlertsCount,
      totalAlertsCount: announcements.length,
      pendingSuggestionsCount,
      totalSuggestionsCount: suggestions.length,
      avgFreq: Math.round(totalFreq / ROUTE_CATALOG.length),
    };
  }, [liveCorridas, announcements, suggestions]);

  const filteredOverviewRoutes = useMemo(() => {
    const q = normalizeText(routeSearch);
    return filterCatalogRoutes(ROUTE_CATALOG, '', categoryFilter).filter((r) => {
      const live = liveCorridas[r.code];
      const currentStatus: CorridaStatus = live?.status ?? 'normal';
      if (statusFilter === 'incidencia' && currentStatus === 'normal') return false;
      if (statusFilter === 'normal' && currentStatus !== 'normal') return false;
      if (statusFilter === 'sin_registro' && Boolean(live)) return false;

      if (!q) return true;
      const displayName = live?.routeName || r.name;
      return (
        normalizeText(r.code).includes(q) ||
        normalizeText(displayName).includes(q) ||
        r.colonias.some((c) => normalizeText(c).includes(q))
      );
    });
  }, [routeSearch, categoryFilter, statusFilter, liveCorridas]);

  const pickerFilteredRoutes = useMemo(
    () => filterCatalogRoutes(ROUTE_CATALOG, alertRouteFilter, 'all'),
    [alertRouteFilter]
  );

  const filteredAnnouncements = useMemo(() => {
    const q = normalizeText(alertSearch);
    return announcements.filter((a) => {
      if (alertFilter === 'visibles' && !a.active) return false;
      if (alertFilter === 'resueltos' && a.active) return false;
      if (!q) return true;
      return (
        normalizeText(a.title).includes(q) ||
        normalizeText(a.message).includes(q) ||
        normalizeText(a.colonia).includes(q) ||
        a.affectedRoutes.some((c) => normalizeText(c).includes(q))
      );
    });
  }, [announcements, alertFilter, alertSearch]);

  const filteredSuggestions = useMemo(
    () => filterAdminSuggestions(suggestions, sugFilter, sugCatFilter, sugSearch),
    [suggestions, sugFilter, sugCatFilter, sugSearch]
  );

  if (!user) {
    return (
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 space-y-4 text-center">
        <div className="w-11 h-11 rounded-full bg-[#EDF2F2] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5 text-slate-700 dark:text-slate-200" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white">
            Acceso Privado · Administración
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
            Área restringida exclusivamente para el propietario del sitio. Inicia sesión con tu cuenta autorizada de Google para administrar rutas, avisos y sugerencias.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void onSignInGoogle()}
            className="px-4 py-2.5 rounded-xl bg-[#00736B] text-white text-sm font-semibold hover:bg-[#005F58] dark:hover:bg-[#008C82] inline-flex items-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Iniciar sesión con Google
          </button>
          {onBackToPublic && (
            <button
              type="button"
              onClick={onBackToPublic}
              className="px-3.5 py-2.5 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] text-xs font-semibold text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer"
            >
              Volver al sitio público
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-[#0D1B26] border border-rose-200 dark:border-rose-800 rounded-xl p-6 space-y-3 text-center">
        <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400 mx-auto" />
        <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white">Acceso denegado</h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
          La cuenta actual (<b>{user.email}</b>) no tiene permisos de administración para este portal.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-3.5 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] text-xs font-semibold text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
          {onBackToPublic && (
            <button
              type="button"
              onClick={onBackToPublic}
              className="px-3.5 py-2 rounded-xl bg-[#00736B] text-white text-xs font-semibold hover:bg-[#005F58] dark:hover:bg-[#008C82] cursor-pointer"
            >
              Volver al sitio público
            </button>
          )}
        </div>
      </div>
    );
  }

  const resetAnnouncementForm = () => {
    setEditingAnnouncementId(null);
    setAlertTitle('');
    setAlertMessage('');
    setAlertSeverity('demora');
    setAlertWaitMin(20);
    setAlertColonia('');
    setAlertRoutes(['TR1']);
    setAlertActive(true);
  };

  const handleEditAnnouncement = (a: AnnouncementRecord) => {
    setEditingAnnouncementId(a.id);
    setAlertTitle(a.title);
    setAlertMessage(a.message);
    setAlertSeverity(a.severity);
    setAlertWaitMin(a.waitMinutes);
    setAlertColonia(a.colonia);
    setAlertRoutes(a.affectedRoutes);
    setAlertActive(a.active);
    setSection('avisos');
    setFeedback(null);
  };

  const handleDuplicateAnnouncement = (a: AnnouncementRecord) => {
    setEditingAnnouncementId(null);
    setAlertTitle(a.title);
    setAlertMessage(a.message);
    setAlertSeverity(a.severity);
    setAlertWaitMin(a.waitMinutes);
    setAlertColonia(a.colonia);
    setAlertRoutes(a.affectedRoutes);
    setAlertActive(true);
    setSection('avisos');
    setFeedback({
      type: 'ok',
      text: 'Aviso copiado en el editor. Ajusta los detalles y presiona "Publicar anuncio en vivo".',
    });
  };

  const handleApplyAnnouncementTemplate = (tpl: AnnouncementTemplate) => {
    setEditingAnnouncementId(null);
    setAlertTitle(tpl.title);
    setAlertMessage(tpl.message);
    setAlertSeverity(tpl.severity);
    setAlertWaitMin(tpl.waitMinutes);
    setAlertColonia(tpl.colonia);
    setAlertRoutes(tpl.routes);
    setAlertActive(true);
    setFeedback({
      type: 'ok',
      text: `Plantilla "${tpl.label}" cargada con ${tpl.routes.length} ruta(s).`,
    });
  };

  const handleConvertSuggestionToAlert = (s: SuggestionRecord) => {
    const draft = suggestionToAnnouncementDraft(s);
    setEditingAnnouncementId(null);
    setAlertTitle(draft.title);
    setAlertMessage(draft.message);
    setAlertSeverity(draft.severity);
    setAlertColonia(draft.colonia);
    setAlertWaitMin(draft.severity === 'demora' ? 15 : 0);
    setAlertRoutes(['TR1']);
    setAlertActive(true);
    setSection('avisos');
    setFeedback({
      type: 'ok',
      text: 'Sugerencia cargada como borrador de aviso. Selecciona las rutas afectadas y publícalo.',
    });
  };

  const handleSaveCorrida = async (e: React.FormEvent) => {
    e.preventDefault();
    const meta = ROUTE_BY_CODE[selectedRouteCode];
    if (!meta) return;
    if (routeNameInput.trim().length < 2) {
      setFeedback({
        type: 'err',
        text: 'El nombre de la ruta debe tener al menos 2 caracteres.',
      });
      return;
    }
    setSavingCorrida(true);
    setFeedback(null);
    try {
      await saveCorrida(
        {
          routeCode: meta.code,
          routeName: routeNameInput.trim(),
          category: meta.category,
          frequencyMinutes: freqMin,
          firstRun,
          lastRun,
          status,
          note,
        },
        user.uid
      );
      setFeedback({
        type: 'ok',
        text: `Corrida de ${meta.code} guardada en vivo para todos los usuarios.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la corrida.',
      });
    } finally {
      setSavingCorrida(false);
    }
  };

  const handleQuickRouteStatus = async (routeCode: string, nextStatus: CorridaStatus) => {
    const meta = ROUTE_BY_CODE[routeCode];
    const live = liveCorridas[routeCode];
    if (!meta) return;
    setBusyBatch(true);
    setFeedback(null);
    try {
      await saveCorrida(
        {
          routeCode: meta.code,
          routeName: live?.routeName || meta.name,
          category: meta.category,
          frequencyMinutes: live?.frequencyMinutes ?? meta.defaultFrequencyMin,
          firstRun: live?.firstRun ?? meta.firstRun,
          lastRun: live?.lastRun ?? meta.lastRun,
          status: nextStatus,
          note:
            nextStatus === 'normal'
              ? 'Servicio normalizado por operación.'
              : live?.note || `Incidencia (${STATUS_META[nextStatus].label}) reportada por operación.`,
        },
        user.uid
      );
      setFeedback({
        type: 'ok',
        text: `Ruta ${meta.code} actualizada a "${STATUS_META[nextStatus].label}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la ruta.',
      });
    } finally {
      setBusyBatch(false);
    }
  };

  const handleResetRouteToBase = async (routeCode: string) => {
    setSavingCorrida(true);
    setFeedback(null);
    try {
      await deleteCorridaOverride(routeCode);
      setConfirmResetCode(null);
      setFeedback({
        type: 'ok',
        text: `Se restableció ${routeCode} a los horarios oficiales del catálogo base.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al restablecer la ruta.',
      });
    } finally {
      setSavingCorrida(false);
    }
  };

  const handleSyncCatalog = async (onlyMissing: boolean) => {
    setBusyBatch(true);
    setFeedback(null);
    try {
      const existing = new Set(Object.keys(liveCorridas));
      const count = await syncCatalogCorridas(user.uid, existing, onlyMissing);
      setFeedback({
        type: 'ok',
        text:
          count === 0
            ? `Todas las ${ROUTE_CATALOG.length} rutas oficiales ya están sincronizadas en Firestore.`
            : `Se sincronizaron ${count} ruta(s) del catálogo oficial en Firestore.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al sincronizar corridas.',
      });
    } finally {
      setBusyBatch(false);
    }
  };

  const handleApplyBulkPreset = async (mode: FrequencyPresetMode) => {
    setBusyBatch(true);
    setFeedback(null);
    try {
      const count = await applyBulkFrequencyPreset(mode, liveCorridas, user.uid);
      const modeLabel =
        mode === 'pico'
          ? 'Hora Pico (TR 6m · AL 10m)'
          : mode === 'valle'
            ? 'Valle / Fin de Semana (TR 12m · AL 20m)'
            : 'Horarios Base Oficiales';
      setFeedback({
        type: 'ok',
        text: `Se aplicó "${modeLabel}" en vivo a ${count} ruta(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al aplicar el ajuste masivo.',
      });
    } finally {
      setBusyBatch(false);
    }
  };

  const handleNormalizeAllDelayed = async () => {
    setBusyBatch(true);
    setFeedback(null);
    try {
      const count = await normalizeDelayedCorridas(liveCorridas, user.uid);
      setFeedback({
        type: 'ok',
        text:
          count === 0
            ? 'No había rutas con incidencias activas.'
            : `Se normalizaron ${count} ruta(s) a operación regular.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al normalizar rutas.',
      });
    } finally {
      setBusyBatch(false);
    }
  };

  const handleExportOperationalReport = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      stats,
      siteViewStats,
      routes: ROUTE_CATALOG.map((r) => {
        const live = liveCorridas[r.code];
        return {
          code: r.code,
          name: live?.routeName || r.name,
          category: r.category,
          frequencyMinutes: live?.frequencyMinutes ?? r.defaultFrequencyMin,
          firstRun: live?.firstRun ?? r.firstRun,
          lastRun: live?.lastRun ?? r.lastRun,
          status: live?.status ?? 'normal',
          note: live?.note ?? '',
        };
      }),
      announcements,
      suggestions,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `platabus-reporte-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'ok',
      text: 'Reporte operativo descargado en formato JSON.',
    });
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (alertTitle.trim().length < 3 || alertMessage.trim().length < 5) {
      setFeedback({
        type: 'err',
        text: 'Escribe un título (mín. 3 letras) y una descripción clara (mín. 5 letras).',
      });
      return;
    }
    setPublishingAlert(true);
    setFeedback(null);
    try {
      if (editingAnnouncementId) {
        await updateAnnouncement(editingAnnouncementId, {
          title: alertTitle,
          message: alertMessage,
          severity: alertSeverity,
          affectedRoutes: alertRoutes,
          waitMinutes: alertWaitMin,
          colonia: alertColonia,
          active: alertActive,
        });
        resetAnnouncementForm();
        setFeedback({
          type: 'ok',
          text: 'Aviso actualizado correctamente en el tablero público.',
        });
      } else {
        await createAnnouncement(
          {
            title: alertTitle,
            message: alertMessage,
            severity: alertSeverity,
            affectedRoutes: alertRoutes,
            waitMinutes: alertWaitMin,
            colonia: alertColonia,
          },
          user.uid
        );
        resetAnnouncementForm();
        setFeedback({
          type: 'ok',
          text: 'Aviso publicado en vivo. Ya es visible arriba para todos los usuarios.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar el aviso.',
      });
    } finally {
      setPublishingAlert(false);
    }
  };

  const handleResolveAllAlerts = async () => {
    setBusyBatch(true);
    setFeedback(null);
    try {
      const count = await resolveAllActiveAnnouncements(announcements);
      setFeedback({
        type: 'ok',
        text:
          count === 0
            ? 'No hay avisos activos para resolver.'
            : `Se marcaron ${count} aviso(s) como resueltos.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al resolver avisos.',
      });
    } finally {
      setBusyBatch(false);
    }
  };

  const handleToggleAnnouncement = async (a: AnnouncementRecord) => {
    setBusyAlertId(a.id);
    setFeedback(null);
    try {
      await toggleAnnouncementActive(a.id, !a.active);
      setFeedback({
        type: 'ok',
        text: a.active
          ? `Aviso "${a.title}" marcado como resuelto y retirado del público.`
          : `Aviso "${a.title}" reactivado para el público.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `No se pudo actualizar el aviso: ${err.message}`
            : 'No se pudo actualizar el aviso.',
      });
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleDeleteAnnouncement = async (a: AnnouncementRecord) => {
    setBusyAlertId(a.id);
    setFeedback(null);
    try {
      await deleteAnnouncement(a.id);
      setConfirmDeleteAlertId(null);
      setFeedback({
        type: 'ok',
        text: `Aviso "${a.title}" eliminado permanentemente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `No se pudo eliminar el aviso: ${err.message}`
            : 'No se pudo eliminar el aviso.',
      });
    } finally {
      setBusyAlertId(null);
    }
  };

  const toggleAlertRoute = (code: string) => {
    setAlertRoutes((prev) => toggleRouteSelection(prev, code, MAX_AFFECTED_ROUTES));
  };

  const handleApplyRouteBatch = (preset: RouteBatchPreset) => {
    setAlertRoutes(selectRoutesByPreset(preset, ROUTE_CATALOG, MAX_AFFECTED_ROUTES));
  };

  const handleUpdateSuggestion = async (s: SuggestionRecord, nextStatus: SuggestionStatus) => {
    const draftNote = sugNotesDraft[s.id] ?? s.adminNote;
    setFeedback(null);
    try {
      await updateSuggestionStatus(s.id, nextStatus, draftNote);
      setFeedback({
        type: 'ok',
        text: `Sugerencia actualizada a "${SUGGESTION_STATUS_META[nextStatus].label}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la sugerencia.',
      });
    }
  };

  const handleConnectDriveClick = async () => {
    if (!onConnectGoogleDrive) return;
    setConnectingDrive(true);
    setFeedback(null);
    setBannerFeedback(null);
    try {
      await onConnectGoogleDrive();
      const hasToken = Boolean(getDriveAccessToken());
      setDriveConnected(hasToken);
      if (hasToken) {
        const msg =
          'Google Drive conectado. Ya puedes subir o eliminar banners en la carpeta "PlataBús Banners".';
        setFeedback({ type: 'ok', text: msg });
        setBannerFeedback({ type: 'ok', text: msg });
      } else {
        const msg =
          'No se recibió permiso de Google Drive. Vuelve a intentar y marca la casilla de acceso a archivos.';
        setFeedback({ type: 'err', text: msg });
        setBannerFeedback({ type: 'err', text: msg, needsDriveAuth: true });
      }
    } catch (err) {
      const msg = formatDrivePopupError(err);
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg, needsDriveAuth: true });
    } finally {
      setConnectingDrive(false);
    }
  };

  const handlePickBannerFile = (file: File | null) => {
    if (bannerPreviewUrl) {
      URL.revokeObjectURL(bannerPreviewUrl);
    }
    setBannerFeedback(null);
    if (!file) {
      setBannerFile(null);
      setBannerPreviewUrl(null);
      return;
    }
    setBannerFile(file);
    setBannerPreviewUrl(URL.createObjectURL(file));
    if (!bannerTitle.trim()) {
      setBannerTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 80));
    }
  };

  const handleUploadBannerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = bannerTitle.trim();
    if (cleanTitle.length < 2) {
      const msg = 'Escribe un título de al menos 2 caracteres.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
      return;
    }

    const clampedOrder = Number.isFinite(bannerOrder)
      ? Math.max(0, Math.min(1000, Math.round(bannerOrder)))
      : banners.length;

    // Mode 1: Direct video URL (YouTube Shorts, YouTube, Drive video, or MP4)
    if (bannerMode === 'video_link') {
      const parsedVideo = parseVideoLinkInput(bannerVideoUrl);
      if (!parsedVideo.ok) {
        setFeedback({ type: 'err', text: parsedVideo.error });
        setBannerFeedback({ type: 'err', text: parsedVideo.error });
        return;
      }
      setUploadingBanner(true);
      setFeedback(null);
      setBannerFeedback(null);
      setBannerUploadStep('Publicando video...');
      try {
        await createBannerRecord({
          title: cleanTitle,
          driveFileId: parsedVideo.driveFileId,
          imageUrl: parsedVideo.imageUrl,
          altText: `${parsedVideo.altPrefix}${bannerAltText.trim() || cleanTitle}`.slice(0, 200),
          linkUrl: parsedVideo.linkUrl,
          active: true,
          displayOrder: clampedOrder,
        });
        setBannerTitle('');
        setBannerAltText('');
        setBannerLinkUrl('');
        setBannerVideoUrl('');
        setBannerOrder(Math.min(1000, banners.length + 1));
        const msg = 'Video publicado en la galería vertical 9:16.';
        setFeedback({ type: 'ok', text: msg });
        setBannerFeedback({ type: 'ok', text: msg });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo publicar el video.';
        setFeedback({ type: 'err', text: msg });
        setBannerFeedback({ type: 'err', text: msg });
      } finally {
        setUploadingBanner(false);
        setBannerUploadStep(null);
      }
      return;
    }

    // Mode 2: Upload 9:16 image poster or video file to Google Drive
    if (!bannerFile) {
      const msg = 'Selecciona una imagen 9:16 o un video MP4/WebM/MOV para subir.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
      return;
    }
    const linkCheck = normalizeBannerLinkUrl(bannerLinkUrl);
    if (!linkCheck.ok) {
      setFeedback({ type: 'err', text: linkCheck.error });
      setBannerFeedback({ type: 'err', text: linkCheck.error });
      return;
    }
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      const msg =
        'Primero conecta tu cuenta de Google Drive para subir y guardar el archivo.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg, needsDriveAuth: true });
      return;
    }

    setUploadingBanner(true);
    setFeedback(null);
    setBannerFeedback(null);
    setBannerUploadStep('1/2 Subiendo archivo a Google Drive...');
    try {
      const uploaded = await uploadBannerToDrive(bannerFile, token, cleanTitle);
      setBannerUploadStep('2/2 Publicando en el sitio...');
      const altPrefix = uploaded.isVideo ? '[VIDEO] ' : '';
      await createBannerRecord({
        title: cleanTitle,
        driveFileId: uploaded.fileId,
        imageUrl: uploaded.imageUrl,
        altText: `${altPrefix}${bannerAltText.trim() || cleanTitle}`.slice(0, 200),
        linkUrl: linkCheck.value,
        active: true,
        displayOrder: clampedOrder,
      });
      handlePickBannerFile(null);
      if (bannerFileInputRef.current) bannerFileInputRef.current.value = '';
      setBannerTitle('');
      setBannerAltText('');
      setBannerLinkUrl('');
      setBannerOrder(Math.min(1000, banners.length + 1));

      const kindLabel = uploaded.isVideo ? 'Video' : 'Poster 9:16';
      if (uploaded.shareWarning) {
        setFeedback({ type: 'ok', text: `${kindLabel} subido y publicado (requiere revisar permiso público en Drive).` });
        setBannerFeedback({
          type: 'warn',
          text: `${kindLabel} guardado y publicado. ${uploaded.shareWarning}`,
          driveFileId: uploaded.fileId,
        });
      } else {
        const msg = `${kindLabel} subido a Google Drive y publicado en la galería vertical 9:16.`;
        setFeedback({ type: 'ok', text: msg });
        setBannerFeedback({ type: 'ok', text: msg, driveFileId: uploaded.fileId });
      }
    } catch (err) {
      const isAuthErr = err instanceof DriveAuthError;
      if (isAuthErr) {
        setDriveConnected(false);
      }
      const msg = err instanceof Error ? err.message : 'No se pudo subir el archivo.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg, needsDriveAuth: isAuthErr });
    } finally {
      setUploadingBanner(false);
      setBannerUploadStep(null);
    }
  };

  const handleToggleBannerActive = async (banner: BannerRecord) => {
    setFeedback(null);
    setBannerFeedback(null);
    try {
      await updateBannerRecord(banner.id, { active: !banner.active });
      const msg = banner.active
        ? `Banner "${banner.title}" ocultado del sitio público.`
        : `Banner "${banner.title}" visible nuevamente en el sitio público.`;
      setFeedback({ type: 'ok', text: msg });
      setBannerFeedback({ type: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el estado del banner.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
    }
  };

  const handleMoveBannerOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const current = banners[index];
    const neighbor = banners[targetIdx];
    const nextCurrentOrder = neighbor.displayOrder === current.displayOrder ? targetIdx : neighbor.displayOrder;
    const nextNeighborOrder = neighbor.displayOrder === current.displayOrder ? index : current.displayOrder;
    setFeedback(null);
    setBannerFeedback(null);
    try {
      await Promise.all([
        updateBannerRecord(current.id, { displayOrder: nextCurrentOrder }),
        updateBannerRecord(neighbor.id, { displayOrder: nextNeighborOrder }),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo reordenar el banner.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
    }
  };

  const handleSaveBannerEdit = async (bannerId: string) => {
    setFeedback(null);
    setBannerFeedback(null);
    const cleanTitle = editBannerTitle.trim();
    if (cleanTitle.length < 2) {
      const msg = 'El título debe tener al menos 2 caracteres.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
      return;
    }
    const linkCheck = normalizeBannerLinkUrl(editBannerLink);
    if (!linkCheck.ok) {
      setFeedback({ type: 'err', text: linkCheck.error });
      setBannerFeedback({ type: 'err', text: linkCheck.error });
      return;
    }
    try {
      await updateBannerRecord(bannerId, {
        title: cleanTitle,
        altText: cleanTitle.slice(0, 200),
        linkUrl: linkCheck.value,
      });
      setEditingBannerId(null);
      const msg = 'Datos del banner actualizados.';
      setFeedback({ type: 'ok', text: msg });
      setBannerFeedback({ type: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudieron guardar los cambios.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
    }
  };

  const handleConfirmDeleteBanner = async (banner: BannerRecord) => {
    setDeletingBannerId(banner.id);
    setFeedback(null);
    setBannerFeedback(null);
    let driveRemoved = false;
    let driveNote = '';
    const token = getDriveAccessToken();
    try {
      const hasRealDriveFile =
        Boolean(banner.driveFileId) && !isExternalPseudoDriveId(banner.driveFileId);
      if (token && hasRealDriveFile) {
        try {
          driveRemoved = await deleteBannerFromDrive(banner.driveFileId, token);
        } catch (driveErr) {
          if (driveErr instanceof DriveAuthError) {
            setDriveConnected(false);
            driveNote = ' (el archivo permanece en tu Drive porque la sesión expiró).';
          } else {
            driveNote = ' (no se pudo borrar la copia en Drive).';
          }
        }
      } else if (hasRealDriveFile) {
        driveNote = ' (conecta Drive si también deseas borrar la copia almacenada allí).';
      }
      await deleteBannerRecord(banner.id);
      setConfirmDeleteBannerId(null);
      const msg = driveRemoved
        ? `Banner "${banner.title}" eliminado del sitio y de Google Drive.`
        : `Banner "${banner.title}" eliminado del sitio${driveNote}`;
      setFeedback({ type: 'ok', text: msg });
      setBannerFeedback({ type: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el banner.';
      setFeedback({ type: 'err', text: msg });
      setBannerFeedback({ type: 'err', text: msg });
    } finally {
      setDeletingBannerId(null);
    }
  };

  const activeBannersCount = banners.filter((b) => b.active).length;

  return (
    <div className="space-y-3.5">
      {/* Admin Header */}
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            Operación PlataBús · Admin Verificado
          </div>
          <div className="text-xs font-bold text-[#0B1F2E] dark:text-white truncate">
            {user.email}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportOperationalReport}
            className="px-2.5 py-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-xs font-medium text-slate-700 dark:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-2.5 py-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-xs font-medium text-slate-700 dark:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Salir
          </button>
        </div>
      </div>

      {/* Views Counter Card */}
      <div
        aria-label="Contador de vistas del portal"
        className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Contador de Vistas</span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              · {siteViewStats?.todayDate ?? 'Sincronizando'}
            </span>
          </div>
          {onRefreshSiteViews && (
            <button
              type="button"
              disabled={refreshingViews}
              onClick={async () => {
                setRefreshingViews(true);
                try {
                  await onRefreshSiteViews();
                } finally {
                  setRefreshingViews(false);
                }
              }}
              className="px-2 py-1 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${refreshingViews ? 'animate-spin' : ''}`} />
              {refreshingViews ? 'Actualizando...' : 'Actualizar'}
            </button>
          )}
        </div>

        {siteViewError && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>No se pudo leer el contador: {siteViewError}</span>
          </div>
        )}

        <div className="grid grid-cols-3 border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl divide-x divide-[#E2EAEA] dark:divide-[#1E3240] overflow-hidden bg-[#F4F7F7]/60 dark:bg-[#10202D]/40">
          <div className="px-2 sm:px-3 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Vistas totales
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#0B1F2E] dark:text-white font-mono-num leading-tight mt-0.5 truncate">
              {(siteViewStats?.totalViews ?? 0).toLocaleString('es-MX')}
            </div>
          </div>

          <div className="px-2 sm:px-3 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Vistas hoy
            </div>
            <div className="text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400 font-mono-num leading-tight mt-0.5 truncate">
              {(siteViewStats?.todayViews ?? 0).toLocaleString('es-MX')}
            </div>
          </div>

          <div className="px-2 sm:px-3 py-2.5 min-w-0">
            <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Vistas Admin
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#0B1F2E] dark:text-white font-mono-num leading-tight mt-0.5 truncate">
              {(siteViewStats?.adminViews ?? 0).toLocaleString('es-MX')}
            </div>
          </div>
        </div>

        {(siteViewStats?.recentDays?.length ?? 0) > 0 && (() => {
          const days = siteViewStats!.recentDays!;
          const maxCount = Math.max(1, ...days.map((d) => d.count));
          return (
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Últimos días registrados</span>
                {siteViewStats?.lastViewedAt && (
                  <span className="font-mono-num">
                    Última:{' '}
                    {new Date(siteViewStats.lastViewedAt).toLocaleTimeString('es-MX', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-7 gap-1.5 items-end h-14 pt-2">
                {days.map((d) => {
                  const pct = Math.max(12, Math.round((d.count / maxCount) * 100));
                  const isToday = d.date === siteViewStats?.todayDate;
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${d.count} vista${d.count === 1 ? '' : 's'}`}
                      className="flex flex-col items-center justify-end h-full gap-1"
                    >
                      <div
                        className={`w-full rounded-sm transition-all ${
                          isToday
                            ? 'bg-emerald-600 dark:bg-emerald-400'
                            : 'bg-slate-300 dark:bg-zinc-700'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] font-mono-num text-slate-500 dark:text-slate-400 leading-none">
                        {d.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Internal Admin Sub-Navigation */}
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-1.5 flex flex-wrap gap-1">
        {(
          [
            ['resumen', `Resumen (${stats.totalRoutes})`],
            ['corrida', 'Corridas'],
            ['avisos', `Avisos (${stats.activeAlertsCount})`],
            ['banners', `Posters y Videos (${activeBannersCount})`],
            ['sugerencias', `Buzón (${stats.pendingSuggestionsCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`flex-1 min-w-[96px] py-2 px-2.5 rounded-xl text-xs font-semibold text-center cursor-pointer transition-colors whitespace-nowrap ${
              section === key
                ? 'bg-[#00736B] text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-[#EDF2F2] dark:hover:bg-[#132635]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* SECTION 1: RESUMEN Y RED */}
      {section === 'resumen' && (
        <div className="space-y-3">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Rutas en Firestore
              </div>
              <div className="text-lg font-bold text-[#0B1F2E] dark:text-white font-mono-num">
                {stats.syncedCount} / {stats.totalRoutes}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {stats.missingCount === 0
                  ? 'Red completa sincronizada'
                  : `${stats.missingCount} con catálogo local`}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Incidencias y Frecuencia
              </div>
              <div className="text-lg font-bold text-[#0B1F2E] dark:text-white font-mono-num">
                {stats.delayedCount} incidencia{stats.delayedCount === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                Paso promedio: ~{stats.avgFreq} min
              </div>
            </div>

            <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Tablero de Avisos
              </div>
              <div className="text-lg font-bold text-[#0B1F2E] dark:text-white font-mono-num">
                {stats.activeAlertsCount} activo{stats.activeAlertsCount === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {stats.totalAlertsCount} registrados en historial
              </div>
            </div>

            <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Buzón Ciudadano
              </div>
              <div className="text-lg font-bold text-[#0B1F2E] dark:text-white font-mono-num">
                {stats.pendingSuggestionsCount} pendiente{stats.pendingSuggestionsCount === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {stats.totalSuggestionsCount} sugerencia(s) recibidas
              </div>
            </div>
          </div>

          {/* Bulk Fleet Operation Mode */}
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                Modo Operativo Global (las {stats.totalRoutes} rutas en 1 clic)
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busyBatch}
                onClick={() => void handleApplyBulkPreset('pico')}
                className="px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-950 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-semibold text-left cursor-pointer disabled:opacity-50"
              >
                Hora Pico · TR 6m / AL 10m
              </button>
              <button
                type="button"
                disabled={busyBatch}
                onClick={() => void handleApplyBulkPreset('valle')}
                className="px-3 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#EDF2F2] dark:hover:bg-[#172C3D] text-xs font-semibold text-left cursor-pointer disabled:opacity-50"
              >
                Valle / Domingo · TR 12m / AL 20m
              </button>
              <button
                type="button"
                disabled={busyBatch}
                onClick={() => void handleSyncCatalog(stats.missingCount > 0)}
                className="px-3 py-2 rounded-xl bg-[#00736B] text-white hover:bg-[#005F58] dark:hover:bg-[#008C82] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Database className="w-3.5 h-3.5" />
                {stats.missingCount > 0
                  ? `Sincronizar ${stats.missingCount} faltantes`
                  : `Sincronizar catálogo base (${stats.totalRoutes})`}
              </button>
              <button
                type="button"
                disabled={busyBatch || stats.delayedCount === 0}
                onClick={() => void handleNormalizeAllDelayed()}
                className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Normalizar incidencias ({stats.delayedCount})
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                Control de Rutas ({filteredOverviewRoutes.length})
              </h3>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
                placeholder="Filtrar por código, nombre o colonia..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'Todas'],
                  ['troncal', 'Troncales'],
                  ['alimentadora', 'Alimentadoras'],
                  ['auxiliares', 'Auxiliares'],
                  ['aeropuerto', 'Aeropuerto'],
                  ['suburbana', 'Suburbanas'],
                ] as const
              ).map(([catKey, lbl]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setCategoryFilter(catKey)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    categoryFilter === catKey
                      ? 'bg-[#00736B] text-white'
                      : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <span className="text-slate-300 dark:text-zinc-700 mx-0.5">|</span>
              {(
                [
                  ['todas', 'Estado: Todos'],
                  ['incidencia', 'Con incidencia'],
                  ['normal', 'Normales'],
                  ['sin_registro', 'Solo catálogo'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    statusFilter === k
                      ? 'bg-[#00736B] text-white'
                      : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
              {filteredOverviewRoutes.map((r) => {
                const live = liveCorridas[r.code];
                const st: CorridaStatus = live?.status ?? 'normal';
                const freq = live?.frequencyMinutes ?? r.defaultFrequencyMin;
                const first = live?.firstRun ?? r.firstRun;
                const last = live?.lastRun ?? r.lastRun;
                const displayName = live?.routeName || r.name;
                return (
                  <div
                    key={r.code}
                    className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 basis-[170px] space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="px-1.5 py-0.5 rounded text-white border border-black/15 dark:border-zinc-400/70 text-[11px] font-bold shrink-0"
                          style={{ backgroundColor: r.color }}
                        >
                          {r.code}
                        </span>
                        <span className="font-bold text-[#0B1F2E] dark:text-white truncate">
                          {displayName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${STATUS_META[st].badgeCls}`}
                        >
                          {STATUS_META[st].label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                        Cada {freq} min · {first}–{last} ·{' '}
                        {live ? 'En Firestore' : 'Catálogo base'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {st === 'normal' ? (
                        <button
                          type="button"
                          disabled={busyBatch}
                          onClick={() => void handleQuickRouteStatus(r.code, 'demora')}
                          className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                        >
                          Demora
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyBatch}
                          onClick={() => void handleQuickRouteStatus(r.code, 'normal')}
                          className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                        >
                          Normalizar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRouteCode(r.code);
                          setSection('corrida');
                          setFeedback(null);
                        }}
                        className="px-2 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[#0B1F2E] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredOverviewRoutes.length === 0 && (
                <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
                  No hay rutas con ese filtro.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: EDITAR CORRIDA */}
      {section === 'corrida' && (
        <form
          onSubmit={(e) => void handleSaveCorrida(e)}
          className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                Editar Corrida, Nombre y Frecuencia
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Los cambios se reflejan en tiempo real para todos los usuarios.
              </p>
            </div>
            <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
              {liveCorridas[selectedRouteCode] ? 'En vivo' : 'Base'}
            </span>
          </div>

          {/* Quick route jump buttons */}
          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl bg-[#F4F7F7] dark:bg-[#10202D]/70">
            {ROUTE_CATALOG.map((r) => {
              const active = selectedRouteCode === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setSelectedRouteCode(r.code)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer border ${
                    active
                      ? 'text-white border-black/20 dark:border-zinc-300'
                      : 'bg-white dark:bg-[#0D1B26] text-slate-700 dark:text-slate-200 border-[#E2EAEA] dark:border-[#1E3240] hover:border-slate-400'
                  }`}
                  style={active ? { backgroundColor: r.color } : undefined}
                >
                  {r.code}
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Ruta a configurar
            </label>
            <select
              value={selectedRouteCode}
              onChange={(e) => setSelectedRouteCode(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
            >
              {ROUTE_CATALOG.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {liveCorridas[r.code]?.routeName || r.name} ({r.htmlGroup})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Nombre visible de la ruta
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={routeNameInput}
              onChange={(e) => setRouteNameInput(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Frecuencia de paso (min)
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {[5, 8, 10, 12, 15, 20, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFreqMin(preset)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold cursor-pointer ${
                      freqMin === preset
                        ? 'bg-[#00736B] text-white'
                        : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                max={180}
                value={freqMin}
                onChange={(e) => setFreqMin(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white font-mono-num"
              />
              <input
                type="time"
                aria-label="Primera corrida"
                value={firstRun}
                onChange={(e) => setFirstRun(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white font-mono-num"
              />
              <input
                type="time"
                aria-label="Última corrida"
                value={lastRun}
                onChange={(e) => setLastRun(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white font-mono-num"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              <span>Cada X minutos</span>
              <span>Primera corrida</span>
              <span>Última corrida</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Estado operativo
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['normal', 'demora', 'desvio', 'suspendida'] as CorridaStatus[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`py-1.5 px-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      status === st
                        ? STATUS_META[st].activeBtnCls
                        : 'bg-white dark:bg-[#10202D] text-slate-700 dark:text-slate-200 border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
                    }`}
                  >
                    {STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nota operativa para usuarios
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {CORRIDA_NOTE_PRESETS.map(([lbl, text]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setNote(text)}
                    className="text-[10px] text-slate-600 dark:text-slate-300 underline hover:text-[#0B1F2E] dark:hover:text-white cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              maxLength={280}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Unidad adicional en hora pico, o desvío temporal por obra."
              className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
            />
          </div>

          {/* Live Preview */}
          <div className="rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] bg-[#F4F7F7] dark:bg-[#10202D] p-2.5 text-xs space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Vista previa pública
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#0B1F2E] dark:text-white truncate">
                {selectedRouteCode} · {routeNameInput || 'Sin nombre'}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${STATUS_META[status].badgeCls}`}
              >
                {STATUS_META[status].label}
              </span>
            </div>
            <div className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
              Cada {freqMin} min · {firstRun} – {lastRun}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={savingCorrida}
              className="flex-1 min-w-[140px] py-2 px-4 rounded-xl bg-[#00736B] text-white text-xs font-semibold hover:bg-[#005F58] dark:hover:bg-[#008C82] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingCorrida ? 'Guardando...' : 'Guardar en vivo'}
            </button>

            {liveCorridas[selectedRouteCode] &&
              (confirmResetCode === selectedRouteCode ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={savingCorrida}
                    onClick={() => void handleResetRouteToBase(selectedRouteCode)}
                    className="px-2.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirmar reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetCode(null)}
                    className="px-2 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] text-xs text-slate-700 dark:text-white cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetCode(selectedRouteCode)}
                  className="px-3 py-2 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-slate-700 dark:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restablecer base
                </button>
              ))}
          </div>
        </form>
      )}

      {/* SECTION 3: AVISOS EN VIVO */}
      {section === 'avisos' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => void handleSaveAnnouncement(e)}
            className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                  {editingAnnouncementId
                    ? 'Editar Aviso Existente'
                    : 'Publicar Anuncio en Vivo'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aparece de inmediato en tarjetas destacadas arriba de la página.
                </p>
              </div>
              {editingAnnouncementId && (
                <button
                  type="button"
                  onClick={resetAnnouncementForm}
                  className="px-2.5 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] text-xs font-medium text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              )}
            </div>

            {/* Quick Notice Templates */}
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Plantillas rápidas (rellenan título, mensaje y rutas):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ANNOUNCEMENT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyAnnouncementTemplate(tpl)}
                    className="px-2 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#EDF2F2] dark:hover:bg-[#172C3D] text-[11px] font-semibold text-[#0B1F2E] dark:text-white cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Título del aviso
                </label>
                <input
                  type="text"
                  maxLength={120}
                  required
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Ej. Tráfico pesado en Tres Cruces"
                  className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Colonia / Punto afectado
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={alertColonia}
                  onChange={(e) => setAlertColonia(e.target.value)}
                  placeholder="Ej. Tres Cruces / Boulevard"
                  className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Severidad
                </label>
                <select
                  value={alertSeverity}
                  onChange={(e) =>
                    setAlertSeverity(e.target.value as AnnouncementSeverity)
                  }
                  className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                >
                  <option value="info">Informativo</option>
                  <option value="demora">Demora</option>
                  <option value="critico">Crítico / Cierre</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Paso estimado actual (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={alertWaitMin}
                  onChange={(e) => setAlertWaitMin(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Descripción de lo que ocurre
              </label>
              <textarea
                rows={2}
                maxLength={600}
                required
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
                placeholder="Describe el desvío, cierre vial o tiempo estimado..."
                className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
              />
            </div>

            {/* Expanded Multi-Route Picker (all 30 routes / MAX 30) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Rutas afectadas ({alertRoutes.length}/{ROUTE_CATALOG.length} · máx {MAX_AFFECTED_ROUTES})
                </label>
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {(
                    [
                      ['all', `Todas (${ROUTE_CATALOG.length})`],
                      ['troncal', 'Troncales (2)'],
                      ['alimentadora', 'Alimentadoras (25)'],
                      ['auxiliares', 'Auxiliares (2)'],
                      ['aeropuerto', 'Aeropuerto (1)'],
                      ['suburbana', 'Suburbanas (2)'],
                      ['clear', 'Limpiar'],
                    ] as const
                  ).map(([preset, lbl]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleApplyRouteBatch(preset)}
                      className="px-2 py-0.5 rounded border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D] font-semibold cursor-pointer"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={alertRouteFilter}
                onChange={(e) => setAlertRouteFilter(e.target.value)}
                placeholder="Buscar ruta por código o colonia (ej. AL11, Siglo XXI)..."
                className="w-full px-2.5 py-1 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
              />

              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl bg-[#F4F7F7]/80 dark:bg-[#10202D]/60">
                {pickerFilteredRoutes.map((r) => {
                  const active = alertRoutes.includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => toggleAlertRoute(r.code)}
                      title={`${r.code} · ${r.name}`}
                      className={`px-2 py-1 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 border transition-colors ${
                        active
                          ? 'text-white shadow-xs'
                          : 'bg-white dark:bg-[#0D1B26] text-slate-700 dark:text-slate-200 border-[#DCE6E6] dark:border-[#1E3240] hover:border-slate-500'
                      }`}
                      style={
                        active
                          ? { backgroundColor: r.color, borderColor: r.color }
                          : undefined
                      }
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : ''}`}
                        style={!active ? { backgroundColor: r.color } : undefined}
                      />
                      {r.code}
                    </button>
                  );
                })}
                {pickerFilteredRoutes.length === 0 && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sin coincidencias.
                  </span>
                )}
              </div>
            </div>

            {editingAnnouncementId && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertActive}
                  onChange={(e) => setAlertActive(e.target.checked)}
                  className="rounded border-[#DCE6E6] dark:border-[#243B4B]"
                />
                Mantener aviso visible para el público
              </label>
            )}

            <button
              type="submit"
              disabled={publishingAlert}
              className="w-full py-2 px-4 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-amber-300"
            >
              {editingAnnouncementId ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              {publishingAlert
                ? 'Guardando...'
                : editingAnnouncementId
                  ? 'Guardar cambios del aviso'
                  : `Publicar anuncio en vivo (${alertRoutes.length} rutas)`}
            </button>
          </form>

          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                Avisos Registrados ({filteredAnnouncements.length})
              </h3>
              <div className="flex items-center gap-1.5">
                {onRefreshAnnouncements && (
                  <button
                    type="button"
                    disabled={refreshingAlerts}
                    onClick={async () => {
                      setRefreshingAlerts(true);
                      try {
                        await onRefreshAnnouncements();
                      } finally {
                        setRefreshingAlerts(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] font-semibold text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshingAlerts ? 'animate-spin' : ''}`} />
                    Actualizar
                  </button>
                )}
                {stats.activeAlertsCount > 0 && (
                  <button
                    type="button"
                    disabled={busyBatch}
                    onClick={() => void handleResolveAllAlerts()}
                    className="px-2.5 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] font-semibold text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer disabled:opacity-60"
                  >
                    Resolver todos ({stats.activeAlertsCount})
                  </button>
                )}
              </div>
            </div>

            {announcementsError && (
              <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Error al sincronizar avisos: {announcementsError}</span>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-2" />
              <input
                type="text"
                value={alertSearch}
                onChange={(e) => setAlertSearch(e.target.value)}
                placeholder="Buscar en avisos por texto, colonia o ruta..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
              />
            </div>

            <div className="flex gap-1">
              {(
                [
                  ['todos', 'Todos'],
                  ['visibles', 'Visibles'],
                  ['resueltos', 'Resueltos'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAlertFilter(k)}
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    alertFilter === k
                      ? 'bg-[#00736B] text-white'
                      : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {filteredAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No hay anuncios en esta categoría.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredAnnouncements.map((a) => (
                  <div
                    key={a.id}
                    className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{a.title}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border ${
                              a.active
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700'
                                : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-600 dark:text-slate-300 border-[#E2EAEA] dark:border-[#1E3240]'
                            }`}
                          >
                            {a.active ? 'Visible' : 'Resuelto'}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">{a.message}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                          Paso: {a.waitMinutes} min · Rutas ({a.affectedRoutes.length}):{' '}
                          {a.affectedRoutes.join(', ') || 'Todas'}
                          {a.colonia ? ` · ${a.colonia}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-[#EDF2F2] dark:border-[#1E3240]">
                      <button
                        type="button"
                        onClick={() => handleDuplicateAnnouncement(a)}
                        className="px-2 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-medium text-slate-700 dark:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        Duplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditAnnouncement(a)}
                        className="px-2 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-medium text-slate-700 dark:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busyAlertId === a.id}
                        onClick={() => void handleToggleAnnouncement(a)}
                        className="px-2 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-medium text-slate-700 dark:text-white cursor-pointer disabled:opacity-60"
                      >
                        {busyAlertId === a.id
                          ? 'Guardando...'
                          : a.active
                            ? 'Resolver'
                            : 'Reactivar'}
                      </button>
                      {confirmDeleteAlertId === a.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyAlertId === a.id}
                            onClick={() => void handleDeleteAnnouncement(a)}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {busyAlertId === a.id ? 'Eliminando...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAlertId === a.id}
                            onClick={() => setConfirmDeleteAlertId(null)}
                            className="px-2 py-1 rounded border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] text-slate-700 dark:text-white cursor-pointer disabled:opacity-60"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAlertId === a.id}
                          onClick={() => setConfirmDeleteAlertId(a.id)}
                          aria-label="Eliminar anuncio"
                          className="p-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: BANNERS EN GOOGLE DRIVE */}
      {section === 'banners' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#00736B] dark:text-teal-400" />
                  Posters 9:16 y Videos
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sube posters verticales (9:16) o videos a Google Drive, o pega un enlace de YouTube Shorts / YouTube / MP4.
                </p>
              </div>
              {onConnectGoogleDrive && (
                <button
                  type="button"
                  disabled={connectingDrive}
                  onClick={() => void handleConnectDriveClick()}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 ${
                    driveConnected
                      ? 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                      : 'bg-[#00736B] text-white hover:bg-[#005F58]'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {connectingDrive
                    ? 'Conectando...'
                    : driveConnected
                      ? 'Reconectar Drive'
                      : 'Conectar Google Drive'}
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1 bg-[#F4F7F7] dark:bg-[#10202D] p-1 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240]">
              {(
                [
                  ['drive', 'Subir archivo (Drive)'],
                  ['video_link', 'Enlace de video'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setBannerMode(mode);
                    setBannerFeedback(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    bannerMode === mode
                      ? 'bg-[#00736B] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F2E] dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {bannerMode === 'drive' && !driveConnected && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                Conecta tu cuenta de Google Drive para subir posters 9:16 o videos. Si usas un enlace de YouTube Shorts o MP4 no necesitas conectar Drive.
              </div>
            )}

            <form
              noValidate
              onSubmit={(e) => void handleUploadBannerSubmit(e)}
              className="space-y-2.5 pt-1"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Título
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    placeholder="Ej. Nuevos horarios TR1"
                    className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                  />
                </div>
                {bannerMode === 'drive' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Enlace opcional (https://...)
                    </label>
                    <input
                      type="text"
                      inputMode="url"
                      maxLength={500}
                      value={bannerLinkUrl}
                      onChange={(e) => setBannerLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Orden
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={bannerOrder}
                      onChange={(e) => setBannerOrder(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                    />
                  </div>
                )}
              </div>

              {bannerMode === 'drive' ? (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Imagen 9:16 (máx. 15 MB) o Video MP4/WebM/MOV (máx. 50 MB)
                    </label>
                    <input
                      ref={bannerFileInputRef}
                      type="file"
                      accept="image/*,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.png,.jpg,.jpeg,.webp,.gif,.avif"
                      onChange={(e) => handlePickBannerFile(e.target.files?.[0] ?? null)}
                      className="w-full text-xs text-slate-700 dark:text-slate-200 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-[#EDF2F2] dark:file:bg-[#10202D] file:text-[#0B1F2E] dark:file:text-white file:font-semibold file:cursor-pointer border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl p-1 bg-white dark:bg-[#07121A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Orden
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={bannerOrder}
                      onChange={(e) => setBannerOrder(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    URL del video (YouTube Shorts, YouTube, Google Drive o .mp4)
                  </label>
                  <input
                    type="url"
                    maxLength={500}
                    value={bannerVideoUrl}
                    onChange={(e) => setBannerVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/shorts/... o https://drive.google.com/file/d/..."
                    className="w-full px-3 py-1.5 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                  />
                </div>
              )}

              {bannerMode === 'drive' && bannerPreviewUrl && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>Vista previa vertical (9:16)</span>
                    <button
                      type="button"
                      onClick={() => {
                        handlePickBannerFile(null);
                        if (bannerFileInputRef.current) bannerFileInputRef.current.value = '';
                      }}
                      className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Quitar archivo
                    </button>
                  </div>
                  <div className="rounded-2xl overflow-hidden border border-[#E2EAEA] dark:border-[#1E3240] bg-black w-[160px] aspect-[9/16] mx-auto">
                    {bannerFile?.type.startsWith('video/') ? (
                      <video
                        src={bannerPreviewUrl}
                        controls
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={bannerPreviewUrl}
                        alt={bannerTitle || 'Vista previa 9:16'}
                        className="block w-full h-full object-cover"
                      />
                    )}
                  </div>
                </div>
              )}

              {bannerFeedback && (
                <div
                  role={bannerFeedback.type === 'err' ? 'alert' : 'status'}
                  className={`rounded-xl border px-3 py-2 text-xs space-y-2 ${
                    bannerFeedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                      : bannerFeedback.type === 'warn'
                        ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                        : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <div>{bannerFeedback.text}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {bannerFeedback.needsDriveAuth && onConnectGoogleDrive && (
                      <button
                        type="button"
                        disabled={connectingDrive}
                        onClick={() => void handleConnectDriveClick()}
                        className="px-2.5 py-1 rounded-lg bg-[#00736B] hover:bg-[#005F58] text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        {connectingDrive ? 'Conectando...' : 'Conectar Google Drive'}
                      </button>
                    )}
                    {bannerFeedback.driveFileId && !isExternalPseudoDriveId(bannerFeedback.driveFileId) && (
                      <a
                        href={`https://drive.google.com/file/d/${encodeURIComponent(bannerFeedback.driveFileId)}/view`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        Abrir en Google Drive
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  uploadingBanner ||
                  (bannerMode === 'drive' ? !bannerFile : !bannerVideoUrl.trim())
                }
                className="w-full py-2 px-4 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                {uploadingBanner
                  ? bannerUploadStep || 'Publicando...'
                  : bannerMode === 'drive'
                    ? 'Subir y publicar en 9:16'
                    : 'Publicar video en 9:16'}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
              Posters y videos publicados ({banners.length})
            </h3>
            {banners.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                Aún no has agregado posters ni videos. Sube uno arriba para mostrarlo en la galería 9:16.
              </p>
            ) : (
              <div className="space-y-2.5">
                {banners.map((b, idx) => {
                  const isEditing = editingBannerId === b.id;
                  return (
                    <div
                      key={b.id}
                      className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 space-y-2 text-xs"
                    >
                      <AdminBannerThumb banner={b} />

                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            maxLength={120}
                            value={editBannerTitle}
                            onChange={(e) => setEditBannerTitle(e.target.value)}
                            placeholder="Título del banner"
                            className="w-full px-2.5 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                          />
                          <input
                            type="url"
                            maxLength={500}
                            value={editBannerLink}
                            onChange={(e) => setEditBannerLink(e.target.value)}
                            placeholder="Enlace opcional (https://...)"
                            className="w-full px-2.5 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSaveBannerEdit(b.id)}
                              className="px-2.5 py-1 rounded-xl bg-[#00736B] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBannerId(null)}
                              className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] text-slate-700 dark:text-white cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{b.title}</span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded border ${
                                  b.active
                                    ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700'
                                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-600 dark:text-slate-300 border-[#E2EAEA] dark:border-[#1E3240]'
                                }`}
                              >
                                {b.active ? 'Visible' : 'Oculto'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Orden #{idx + 1}
                              {b.linkUrl ? ` · ${b.linkUrl}` : ' · Sin enlace'}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveBannerOrder(idx, -1)}
                              aria-label="Mover banner arriba"
                              className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer disabled:opacity-40"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === banners.length - 1}
                              onClick={() => void handleMoveBannerOrder(idx, 1)}
                              aria-label="Mover banner abajo"
                              className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer disabled:opacity-40"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleBannerActive(b)}
                              className="px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] text-[11px] font-medium text-slate-700 dark:text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              {b.active ? (
                                <>
                                  <EyeOff className="w-3 h-3" />
                                  Ocultar
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3 h-3" />
                                  Mostrar
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBannerId(b.id);
                                setEditBannerTitle(b.title);
                                setEditBannerLink(b.linkUrl || '');
                              }}
                              aria-label="Editar banner"
                              className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {b.driveFileId && !isExternalPseudoDriveId(b.driveFileId) && (
                              <a
                                href={`https://drive.google.com/file/d/${encodeURIComponent(b.driveFileId)}/view`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Ver archivo en Google Drive"
                                className="p-1.5 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-slate-700 dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {confirmDeleteBannerId === b.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingBannerId === b.id}
                                  onClick={() => void handleConfirmDeleteBanner(b)}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {deletingBannerId === b.id ? 'Borrando...' : 'Confirmar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBannerId(null)}
                                  className="px-2 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] text-slate-700 dark:text-white cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBannerId(b.id)}
                                aria-label="Eliminar banner"
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: BUZÓN DE SUGERENCIAS */}
      {section === 'sugerencias' && (
        <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                Sugerencias para Cambiar la Página ({suggestions.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Propuestas enviadas por usuarios desde el buzón público.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-2" />
              <input
                type="text"
                value={sugSearch}
                onChange={(e) => setSugSearch(e.target.value)}
                placeholder="Buscar sugerencia o colonia..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
              />
            </div>
            <select
              aria-label="Filtrar sugerencias por categoría"
              value={sugCatFilter}
              onChange={(e) => setSugCatFilter(e.target.value as SuggestionCategory | 'todas')}
              className="w-full px-3 py-1.5 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
            >
              <option value="todas">Categoría: Todas</option>
              <option value="rutas">Rutas y paradas</option>
              <option value="mapa">Mapa y símbolos</option>
              <option value="datos">Colonias y horarios</option>
              <option value="funcion">Nueva función</option>
              <option value="otro">Otro</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                ['todas', 'Todas'],
                ['pendiente', 'Pendientes'],
                ['en_revision', 'En revisión'],
                ['implementada', 'Implementadas'],
                ['descartada', 'Descartadas'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSugFilter(k)}
                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  sugFilter === k
                    ? 'bg-[#00736B] text-white'
                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {filteredSuggestions.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
              No hay sugerencias que coincidan con los filtros actuales.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSuggestions.map((s) => {
                const badge = SUGGESTION_STATUS_META[s.status];
                const draftNote = sugNotesDraft[s.id] ?? s.adminNote;
                return (
                  <div
                    key={s.id}
                    className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#0B1F2E] dark:text-white">{s.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {SUGGESTION_CAT_LABEL[s.category] ?? s.category} ·{' '}
                          {s.authorName || 'Visitante anónimo'}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {s.message}
                    </p>

                    <div className="space-y-1.5 pt-1 border-t border-[#EDF2F2] dark:border-[#1E3240]">
                      <input
                        type="text"
                        maxLength={280}
                        value={draftNote}
                        onChange={(e) =>
                          setSugNotesDraft((prev) => ({
                            ...prev,
                            [s.id]: e.target.value,
                          }))
                        }
                        placeholder="Nota interna de seguimiento (opcional)..."
                        className="w-full px-2.5 py-1 text-xs border border-[#DCE6E6] dark:border-[#243B4B] rounded bg-[#F4F7F7] dark:bg-[#07121A] text-[#0B1F2E] dark:text-white"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              'pendiente',
                              'en_revision',
                              'implementada',
                              'descartada',
                            ] as SuggestionStatus[]
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleUpdateSuggestion(s, st)}
                              className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${
                                s.status === st
                                  ? 'bg-[#00736B] text-white border-[#00736B] dark:border-teal-400'
                                  : 'bg-white dark:bg-[#10202D] text-slate-700 dark:text-slate-200 border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
                              }`}
                            >
                              {SUGGESTION_STATUS_META[st].label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleConvertSuggestionToAlert(s)}
                            className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 hover:bg-amber-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <BellPlus className="w-3 h-3" />
                            Crear aviso
                          </button>
                          {confirmDeleteSugId === s.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteSuggestion(s.id);
                                  setConfirmDeleteSugId(null);
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSugId(null)}
                                className="px-2 py-0.5 rounded border border-[#DCE6E6] dark:border-[#243B4B] text-[11px] text-slate-700 dark:text-white cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSugId(s.id)}
                              aria-label="Eliminar sugerencia"
                              className="p-1 rounded border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
