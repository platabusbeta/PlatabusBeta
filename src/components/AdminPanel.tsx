import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Edit3,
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
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ROUTE_BY_CODE, ROUTE_CATALOG } from '../data/platabusNetwork';
import {
  createAnnouncement,
  deleteAnnouncement,
  deleteCorridaOverride,
  deleteSuggestion,
  normalizeDelayedCorridas,
  resolveAllActiveAnnouncements,
  saveCorrida,
  syncCatalogCorridas,
  toggleAnnouncementActive,
  updateAnnouncement,
  updateSuggestionStatus,
} from '../firebase/transitService';
import {
  AnnouncementRecord,
  AnnouncementSeverity,
  CorridaRecord,
  CorridaStatus,
  SuggestionRecord,
  SuggestionStatus,
} from '../types/transit';
import { normalizeText } from '../utils/routing';

interface AdminPanelProps {
  user: User | null;
  isAdmin: boolean;
  liveCorridas: Record<string, CorridaRecord>;
  announcements: AnnouncementRecord[];
  suggestions: SuggestionRecord[];
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToPublic?: () => void;
}

type AdminSection = 'resumen' | 'corrida' | 'avisos' | 'sugerencias';

const STATUS_META: Record<
  CorridaStatus,
  { label: string; badgeCls: string; activeBtnCls: string }
> = {
  normal: {
    label: 'Normal',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    activeBtnCls: 'bg-emerald-700 text-white border-emerald-700',
  },
  demora: {
    label: 'Demora',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
    activeBtnCls: 'bg-amber-600 text-white border-amber-600',
  },
  desvio: {
    label: 'Desvío',
    badgeCls: 'bg-orange-50 text-orange-900 border-orange-200',
    activeBtnCls: 'bg-orange-600 text-white border-orange-600',
  },
  suspendida: {
    label: 'Suspendida',
    badgeCls: 'bg-rose-50 text-rose-900 border-rose-200',
    activeBtnCls: 'bg-rose-700 text-white border-rose-700',
  },
};

const SUGGESTION_STATUS_META: Record<
  SuggestionStatus,
  { label: string; cls: string }
> = {
  pendiente: { label: 'Pendiente', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
  en_revision: { label: 'En revisión', cls: 'bg-sky-50 text-sky-900 border-sky-200' },
  implementada: { label: 'Implementada', cls: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
  descartada: { label: 'Descartada', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const SUGGESTION_CAT_LABEL: Record<string, string> = {
  rutas: 'Rutas y paradas',
  mapa: 'Mapa y símbolos',
  datos: 'Colonias y horarios',
  funcion: 'Nueva función',
  otro: 'Otro',
};

export function AdminPanel({
  user,
  isAdmin,
  liveCorridas,
  announcements,
  suggestions,
  onSignInGoogle,
  onSignOut,
  onBackToPublic,
}: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('resumen');

  // Resumen & Red state
  const [routeSearch, setRouteSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todas' | 'incidencia' | 'normal' | 'sin_registro'>('todas');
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
  const [alertActive, setAlertActive] = useState<boolean>(true);
  const [publishingAlert, setPublishingAlert] = useState(false);
  const [alertFilter, setAlertFilter] = useState<'todos' | 'visibles' | 'resueltos'>('todos');
  const [confirmDeleteAlertId, setConfirmDeleteAlertId] = useState<string | null>(null);

  // Suggestions triage state
  const [sugFilter, setSugFilter] = useState<SuggestionStatus | 'todas'>('todas');
  const [sugNotesDraft, setSugNotesDraft] = useState<Record<string, string>>({});
  const [confirmDeleteSugId, setConfirmDeleteSugId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
      pendingSuggestionsCount,
      avgFreq: Math.round(totalFreq / ROUTE_CATALOG.length),
    };
  }, [liveCorridas, announcements, suggestions]);

  const filteredOverviewRoutes = useMemo(() => {
    const q = normalizeText(routeSearch);
    return ROUTE_CATALOG.filter((r) => {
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
  }, [routeSearch, statusFilter, liveCorridas]);

  const filteredAnnouncements = useMemo(() => {
    if (alertFilter === 'visibles') return announcements.filter((a) => a.active);
    if (alertFilter === 'resueltos') return announcements.filter((a) => !a.active);
    return announcements;
  }, [announcements, alertFilter]);

  const filteredSuggestions = useMemo(() => {
    if (sugFilter === 'todas') return suggestions;
    return suggestions.filter((s) => s.status === sugFilter);
  }, [suggestions, sugFilter]);

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
        <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5 text-slate-700" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            Acceso Privado · Administración
          </h2>
          <p className="text-xs text-slate-600 max-w-sm mx-auto">
            Área restringida exclusivamente para el propietario del sitio. Inicia sesión con tu cuenta autorizada de Google para administrar rutas, avisos y sugerencias.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void onSignInGoogle()}
            className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Iniciar sesión con Google
          </button>
          {onBackToPublic && (
            <button
              type="button"
              onClick={onBackToPublic}
              className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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
      <div className="bg-white border border-rose-200 rounded-xl p-6 space-y-3 text-center">
        <ShieldAlert className="w-7 h-7 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Acceso denegado</h2>
        <p className="text-xs text-slate-600 max-w-sm mx-auto">
          La cuenta actual (<b>{user.email}</b>) no tiene permisos de administración para este portal.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
          {onBackToPublic && (
            <button
              type="button"
              onClick={onBackToPublic}
              className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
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

  const handleQuickNormalizeRoute = async (routeCode: string) => {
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
          status: 'normal',
          note: 'Servicio normalizado por operación.',
        },
        user.uid
      );
      setFeedback({
        type: 'ok',
        text: `Ruta ${meta.code} marcada nuevamente con operación normal.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo normalizar la ruta.',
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
          text: 'Aviso publicado en vivo. Ya es visible como aviso principal para los usuarios.',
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

  const toggleAlertRoute = (code: string) => {
    setAlertRoutes((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : prev.length < 10
          ? [...prev, code]
          : prev
    );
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

  return (
    <div className="space-y-3.5">
      {/* Admin Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Operación PlataBús · Admin Verificado
          </div>
          <div className="text-xs font-bold text-slate-900 truncate">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          Salir
        </button>
      </div>

      {/* Internal Admin Sub-Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1">
        {(
          [
            ['resumen', `Resumen (${stats.totalRoutes})`],
            ['corrida', 'Corridas'],
            ['avisos', `Avisos (${stats.activeAlertsCount})`],
            ['sugerencias', `Buzón (${stats.pendingSuggestionsCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`py-2 px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              section === key
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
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
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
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
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 font-medium">Rutas en Firestore</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num">
                {stats.syncedCount} / {stats.totalRoutes}
              </div>
              <div className="text-[11px] text-slate-500">
                {stats.missingCount === 0
                  ? 'Red completa sincronizada'
                  : `${stats.missingCount} con base local`}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] text-slate-500 font-medium">Estado y Buzón</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num">
                {stats.delayedCount} incidencia{stats.delayedCount === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num">
                {stats.activeAlertsCount} avisos · {stats.pendingSuggestionsCount} sugerencias
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyBatch}
              onClick={() => void handleSyncCatalog(stats.missingCount > 0)}
              className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-slate-400"
            >
              <Database className="w-3.5 h-3.5" />
              {stats.missingCount > 0
                ? `Sincronizar ${stats.missingCount} faltantes`
                : `Resincronizar red completa (${stats.totalRoutes})`}
            </button>
            {stats.delayedCount > 0 && (
              <button
                type="button"
                disabled={busyBatch}
                onClick={() => void handleNormalizeAllDelayed()}
                className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Normalizar ({stats.delayedCount})
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Control de Rutas ({filteredOverviewRoutes.length})
              </h3>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
                placeholder="Filtrar por código, nombre o colonia..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['todas', 'Todas'],
                  ['incidencia', 'Con incidencia'],
                  ['normal', 'Normales'],
                  ['sin_registro', 'Sin override vivo'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    statusFilter === k
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
                    className="border border-slate-200 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="px-1.5 py-0.5 rounded text-white text-[11px] font-bold shrink-0"
                          style={{ backgroundColor: r.color }}
                        >
                          {r.code}
                        </span>
                        <span className="font-bold text-slate-900 truncate">{displayName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${STATUS_META[st].badgeCls}`}
                        >
                          {STATUS_META[st].label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        Cada {freq} min · {first}–{last} ·{' '}
                        {live ? 'En Firestore' : 'Catálogo base'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {st !== 'normal' && (
                        <button
                          type="button"
                          onClick={() => void handleQuickNormalizeRoute(r.code)}
                          className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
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
                        className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredOverviewRoutes.length === 0 && (
                <div className="text-xs text-slate-500 text-center py-4">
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
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Editar Corrida, Nombre y Frecuencia
              </h3>
              <p className="text-xs text-slate-500">
                Los cambios se reflejan en tiempo real para todos los usuarios.
              </p>
            </div>
            <span className="text-[11px] font-mono-num text-slate-500 shrink-0">
              {liveCorridas[selectedRouteCode] ? 'En vivo' : 'Base'}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ruta a configurar
            </label>
            <select
              value={selectedRouteCode}
              onChange={(e) => setSelectedRouteCode(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {ROUTE_CATALOG.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {liveCorridas[r.code]?.routeName || r.name} ({r.htmlGroup})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nombre visible de la ruta
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={routeNameInput}
              onChange={(e) => setRouteNameInput(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">
                Frecuencia de paso (min)
              </label>
              <div className="flex items-center gap-1">
                {[5, 8, 10, 12, 15, 20, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFreqMin(preset)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-semibold cursor-pointer ${
                      freqMin === preset
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
              <input
                type="time"
                aria-label="Primera corrida"
                value={firstRun}
                onChange={(e) => setFirstRun(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
              <input
                type="time"
                aria-label="Última corrida"
                value={lastRun}
                onChange={(e) => setLastRun(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-500 mt-0.5">
              <span>Cada X minutos</span>
              <span>Primera corrida</span>
              <span>Última corrida</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Estado operativo
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['normal', 'demora', 'desvio', 'suspendida'] as CorridaStatus[]).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      status === st
                        ? STATUS_META[st].activeBtnCls
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">
                Nota operativa para usuarios
              </label>
              <button
                type="button"
                onClick={() =>
                  setNote('Desvío temporal por obra vial; consultar paraderos alternos.')
                }
                className="text-[10px] text-slate-600 underline hover:text-slate-900 cursor-pointer"
              >
                Plantilla desvío
              </button>
            </div>
            <input
              type="text"
              maxLength={280}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Unidad adicional en hora pico, o desvío temporal por obra."
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={savingCorrida}
              className="flex-1 py-2 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-slate-400"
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
                    className="px-2.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirmar reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetCode(null)}
                    className="px-2 py-2 rounded-lg border border-slate-300 text-xs text-slate-700 cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetCode(selectedRouteCode)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingAnnouncementId
                    ? 'Editar Aviso Existente'
                    : 'Publicar Anuncio en Vivo'}
                </h3>
                <p className="text-xs text-slate-500">
                  Aparece de inmediato en la vista principal de la página.
                </p>
              </div>
              {editingAnnouncementId && (
                <button
                  type="button"
                  onClick={resetAnnouncementForm}
                  className="px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Título del aviso
                </label>
                <input
                  type="text"
                  maxLength={120}
                  required
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Ej. Tráfico pesado en Tres Cruces"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Colonia / Punto afectado
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={alertColonia}
                  onChange={(e) => setAlertColonia(e.target.value)}
                  placeholder="Ej. Tres Cruces / Boulevard"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Severidad
                </label>
                <select
                  value={alertSeverity}
                  onChange={(e) =>
                    setAlertSeverity(e.target.value as AnnouncementSeverity)
                  }
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="info">Informativo</option>
                  <option value="demora">Demora</option>
                  <option value="critico">Crítico / Cierre</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Paso estimado actual (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={alertWaitMin}
                  onChange={(e) => setAlertWaitMin(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Descripción de lo que ocurre
              </label>
              <textarea
                rows={2}
                maxLength={600}
                required
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
                placeholder="Describe el desvío, cierre vial o tiempo estimado..."
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Rutas afectadas ({alertRoutes.length}/10)
                </label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setAlertRoutes(['TR1', 'TR2'])}
                    className="text-slate-600 underline hover:text-slate-900 cursor-pointer"
                  >
                    Troncales
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertRoutes([])}
                    className="text-slate-600 underline hover:text-slate-900 cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto p-1.5 border border-slate-200 rounded-lg">
                {ROUTE_CATALOG.map((r) => {
                  const active = alertRoutes.includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => toggleAlertRoute(r.code)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {r.code}
                    </button>
                  );
                })}
              </div>
            </div>

            {editingAnnouncementId && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertActive}
                  onChange={(e) => setAlertActive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Mantener aviso visible para el público
              </label>
            )}

            <button
              type="submit"
              disabled={publishingAlert}
              className="w-full py-2 px-4 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:bg-amber-300"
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
                  : 'Publicar anuncio en vivo'}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Avisos Registrados ({filteredAnnouncements.length})
              </h3>
              {stats.activeAlertsCount > 0 && (
                <button
                  type="button"
                  disabled={busyBatch}
                  onClick={() => void handleResolveAllAlerts()}
                  className="px-2.5 py-1 rounded border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Resolver todos ({stats.activeAlertsCount})
                </button>
              )}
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
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {filteredAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500">
                No hay anuncios en esta categoría.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredAnnouncements.map((a) => (
                  <div
                    key={a.id}
                    className="border border-slate-200 rounded-lg p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{a.title}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border ${
                              a.active
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {a.active ? 'Visible' : 'Resuelto'}
                          </span>
                        </div>
                        <div className="text-slate-600">{a.message}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          Paso: {a.waitMinutes} min · Rutas:{' '}
                          {a.affectedRoutes.join(', ') || 'Todas'}
                          {a.colonia ? ` · ${a.colonia}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleEditAnnouncement(a)}
                        className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleAnnouncementActive(a.id, !a.active)}
                        className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-50 text-[11px] font-medium cursor-pointer"
                      >
                        {a.active ? 'Resolver' : 'Reactivar'}
                      </button>
                      {confirmDeleteAlertId === a.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void deleteAnnouncement(a.id);
                              setConfirmDeleteAlertId(null);
                            }}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAlertId(null)}
                            className="px-2 py-1 rounded border border-slate-300 text-[11px] text-slate-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAlertId(a.id)}
                          aria-label="Eliminar anuncio"
                          className="p-1.5 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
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

      {/* SECTION 4: BUZÓN DE SUGERENCIAS */}
      {section === 'sugerencias' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-slate-700" />
                Sugerencias para Cambiar la Página ({suggestions.length})
              </h3>
              <p className="text-xs text-slate-500">
                Propuestas enviadas por usuarios desde el buzón público.
              </p>
            </div>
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
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {filteredSuggestions.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-6">
              No hay sugerencias en esta categoría por ahora.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSuggestions.map((s) => {
                const badge = SUGGESTION_STATUS_META[s.status];
                const draftNote = sugNotesDraft[s.id] ?? s.adminNote;
                return (
                  <div
                    key={s.id}
                    className="border border-slate-200 rounded-lg p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">{s.title}</div>
                        <div className="text-[11px] text-slate-500">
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

                    <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                      {s.message}
                    </p>

                    <div className="space-y-1.5 pt-1 border-t border-slate-100">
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
                        className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-slate-50"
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
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {SUGGESTION_STATUS_META[st].label}
                            </button>
                          ))}
                        </div>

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
                              className="px-2 py-0.5 rounded border border-slate-300 text-[11px] text-slate-700 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSugId(s.id)}
                            aria-label="Eliminar sugerencia"
                            className="p-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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
