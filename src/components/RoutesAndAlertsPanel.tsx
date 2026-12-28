import { motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  MapPin,
  Megaphone,
  Search,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  PLATABUS_NETWORK,
  ROUTE_BY_CODE,
  ROUTE_CATALOG,
} from '../data/platabusNetwork';
import {
  AnnouncementRecord,
  AnnouncementSeverity,
  CitizenReportRecord,
  CorridaRecord,
  CorridaStatus,
  RouteCategory,
} from '../types/transit';
import {
  CITIZEN_REPORT_CATEGORIES,
  formatReportAge,
  formatReportClock,
  isReportExpired,
} from '../utils/citizenReports';
import { categoryLabel, getNextBusWaitEstimate } from '../utils/fares';
import { getStopsForRoute, normalizeText } from '../utils/routing';
import { getRouteServiceStatus } from '../utils/schedule';
import { buildAnnouncementsSpeechText, buildRouteSpeechText } from '../utils/speech';

interface RoutesAndAlertsPanelProps {
  liveCorridas: Record<string, CorridaRecord>;
  announcements: AnnouncementRecord[];
  citizenReports: CitizenReportRecord[];
  selectedRouteCode: string | null;
  selectedVariant: number | 'all';
  initialSection?: 'rutas' | 'avisos';
  onSelectRoute: (code: string | null) => void;
  onSelectVariant: (variant: number | 'all') => void;
  onFocusStop: (stopIdx: number) => void;
  onFocusCoords: (coords: [number, number], label: string) => void;
  onOpenReportModal: () => void;
  onVoteReport: (reportId: string, vote: 'active' | 'resolved') => void;
  onSpeakText: (text: string, id: string) => void;
  onStopSpeaking: () => void;
  speakingId: string | null;
}

const STATUS_BADGE: Record<
  CorridaStatus,
  { label: string; cls: string }
> = {
  normal: {
    label: 'Normal',
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700',
  },
  demora: {
    label: 'Con demora',
    cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-700',
  },
  desvio: {
    label: 'Desvío activo',
    cls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-700',
  },
  suspendida: {
    label: 'Suspendida',
    cls: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-700',
  },
};

type RouteFilterKey = RouteCategory | 'auxiliares' | 'todas';

export function RoutesAndAlertsPanel({
  liveCorridas,
  announcements,
  citizenReports,
  selectedRouteCode,
  selectedVariant,
  initialSection = 'avisos',
  onSelectRoute,
  onSelectVariant,
  onFocusStop,
  onFocusCoords,
  onOpenReportModal,
  onVoteReport,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: RoutesAndAlertsPanelProps) {
  const [section, setSection] = useState<'rutas' | 'avisos'>(initialSection);
  const [catFilter, setCatFilter] = useState<RouteFilterKey>('todas');
  const [routeQuery, setRouteQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<AnnouncementSeverity | 'todas'>('todas');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const filteredRoutes = useMemo(() => {
    const q = normalizeText(routeQuery);
    return ROUTE_CATALOG.filter((r) => {
      if (catFilter === 'auxiliares' && r.htmlGroup !== 'Auxiliares') return false;
      if (
        catFilter !== 'todas' &&
        catFilter !== 'auxiliares' &&
        r.category !== catFilter
      ) {
        return false;
      }
      if (!q) return true;
      const liveName = liveCorridas[r.code]?.routeName || r.name;
      return (
        normalizeText(r.code).includes(q) ||
        normalizeText(liveName).includes(q) ||
        normalizeText(r.corridorSummary).includes(q) ||
        r.colonias.some((c) => normalizeText(c).includes(q))
      );
    });
  }, [catFilter, routeQuery, liveCorridas]);

  const filteredAnnouncements = useMemo(() => {
    if (severityFilter === 'todas') return announcements;
    return announcements.filter((a) => a.severity === severityFilter);
  }, [announcements, severityFilter]);

  const activeRouteMeta = selectedRouteCode ? ROUTE_BY_CODE[selectedRouteCode] : null;
  const activeRouteStops = useMemo(() => {
    if (!selectedRouteCode) return [];
    const variantArg = selectedVariant === 'all' ? undefined : selectedVariant;
    return getStopsForRoute(selectedRouteCode, variantArg);
  }, [selectedRouteCode, selectedVariant]);

  const activeRouteTracesCount = useMemo(() => {
    if (!selectedRouteCode) return 1;
    return PLATABUS_NETWORK.traces.filter((t) => t.code === selectedRouteCode).length;
  }, [selectedRouteCode]);

  const isReadingAlerts = speakingId === 'alerts-list';

  return (
    <div className="space-y-5">
      {/* Animated Segmented Capsule Switcher */}
      <div className="surface-card rounded-2xl sm:rounded-full p-1 sm:p-1.5 grid grid-cols-2 sm:inline-flex w-full sm:w-auto gap-1">
        <button
          type="button"
          onClick={() => setSection('avisos')}
          className={`relative px-2.5 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-extrabold text-center leading-tight whitespace-nowrap flex items-center justify-center cursor-pointer transition-colors ${
            section === 'avisos'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {section === 'avisos' && (
            <motion.span
              layoutId="routesSectionTab"
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="absolute inset-0 rounded-xl sm:rounded-full bg-gradient-to-r from-[#F97316] to-rose-500 border-b-2 border-orange-800 shadow-md shadow-orange-500/30"
            />
          )}
          <span className="relative z-10 sm:hidden">Avisos ({announcements.length})</span>
          <span className="relative z-10 hidden sm:inline">Avisos en Vivo ({announcements.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('rutas')}
          className={`relative px-2.5 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-extrabold text-center leading-tight whitespace-nowrap flex items-center justify-center cursor-pointer transition-colors ${
            section === 'rutas'
              ? 'text-white'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {section === 'rutas' && (
            <motion.span
              layoutId="routesSectionTab"
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="absolute inset-0 rounded-xl sm:rounded-full bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-2 border-emerald-800 shadow-md shadow-emerald-500/30"
            />
          )}
          <span className="relative z-10 sm:hidden">Rutas ({ROUTE_CATALOG.length})</span>
          <span className="relative z-10 hidden sm:inline">Rutas y Frecuencias ({ROUTE_CATALOG.length})</span>
        </button>
      </div>

      {section === 'avisos' ? (
        <div className="space-y-5">
          <div className="surface-card rounded-[2rem] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Avisos en Vivo y Tiempos de Paso
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 mt-0.5">
                  Reportes publicados por operación sobre obras, bloqueos, lluvia o retrasos momentáneos.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  isReadingAlerts
                    ? onStopSpeaking()
                    : onSpeakText(
                        buildAnnouncementsSpeechText(filteredAnnouncements),
                        'alerts-list'
                      )
                }
                aria-label={isReadingAlerts ? 'Detener audio de avisos' : 'Escuchar lista de avisos'}
                className={`btn-3d h-10 px-4 rounded-full border-2 border-b-[3px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isReadingAlerts
                    ? 'bg-[#EC4899] text-white border-pink-700 border-b-pink-900 shadow-sm'
                    : 'bg-fuchsia-50 dark:bg-slate-800 text-fuchsia-800 dark:text-fuchsia-200 border-fuchsia-200 border-b-fuchsia-400 dark:border-slate-600'
                }`}
              >
                {isReadingAlerts ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {isReadingAlerts ? 'Detener' : 'Escuchar avisos'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['todas', 'Todos', 'bg-[#0F172A] text-white border-slate-700'],
                  ['critico', 'Crítico', 'bg-rose-600 text-white border-rose-900'],
                  ['demora', 'Demora', 'bg-[#F97316] text-white border-orange-800'],
                  ['info', 'Informativo', 'bg-[#2563EB] text-white border-blue-900'],
                ] as const
              ).map(([key, label, activeCls]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSeverityFilter(key)}
                  className={`btn-3d px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer border-b-[3px] ${
                    severityFilter === key
                      ? `${activeCls} shadow-md`
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-2 border-slate-200 border-b-slate-300 dark:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 flex items-center justify-center mx-auto">
                <Info className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Sin incidencias reportadas en este momento
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Las {ROUTE_CATALOG.length} rutas Troncales, Alimentadoras, Auxiliares, Aeropuerto y Suburbanas operan con sus frecuencias habituales y servicio gratuito.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAnnouncements.map((a) => {
                const isCrit = a.severity === 'critico';
                const isDelay = a.severity === 'demora';
                const icon = isCrit ? (
                  <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
                ) : isDelay ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
                );
                const cardCls = isCrit
                  ? 'bg-rose-50/95 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-500/60'
                  : isDelay
                    ? 'bg-amber-50/95 dark:bg-amber-950/65 border border-amber-300 dark:border-amber-500/60'
                    : 'bg-sky-50/95 dark:bg-sky-950/65 border border-sky-300 dark:border-sky-500/60';
                const sevTagCls = isCrit
                  ? 'platabus-alert-blink bg-rose-600 text-white'
                  : isDelay
                    ? 'bg-amber-600 text-white'
                    : 'bg-sky-600 text-white';
                const sevLabel = isCrit ? 'CRÍTICO' : isDelay ? 'DEMORA' : 'INFO';
                return (
                  <div
                    key={a.id}
                    className={`${cardCls} rounded-2xl p-4 sm:p-5 space-y-2.5 shadow-sm`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1 basis-[180px]">
                        {icon}
                        <div>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide mb-1 ${sevTagCls}`}
                          >
                            {sevLabel}
                          </span>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {a.title}
                          </div>
                          {a.colonia && (
                            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              Zona / Colonia: {a.colonia}
                            </div>
                          )}
                        </div>
                      </div>
                      {a.waitMinutes > 0 && (
                        <span className="px-2.5 py-1 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-bold font-mono-num whitespace-nowrap shrink-0">
                          Pasan cada ~{a.waitMinutes} min
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                      {a.message}
                    </p>

                    {a.affectedRoutes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Rutas:</span>
                        {a.affectedRoutes.map((code) => {
                          const meta = ROUTE_BY_CODE[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => onSelectRoute(code)}
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white shadow-sm cursor-pointer hover:brightness-110 transition-all"
                              style={{ backgroundColor: meta?.color ?? '#0F172A' }}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Citizen Incident Reports (Waze-style localStorage alerts) */}
          <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-rose-500 shrink-0" />
                  Alertas ciudadanas ({citizenReports.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Reportes compartidos desde el mapa (guardados temporalmente en este dispositivo).
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReportModal}
                className="btn-3d group h-11 px-4 rounded-full bg-gradient-to-r from-[#F97316] to-rose-500 border-b-4 border-orange-800 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer shrink-0 shadow-lg shadow-orange-500/30"
              >
                <Megaphone className="w-4 h-4 transition-transform group-hover:rotate-12" />
                Reportar incidente
              </button>
            </div>

            {citizenReports.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Aún no hay reportes ciudadanos registrados. Usa &ldquo;Reportar incidente&rdquo; para avisar sobre desvíos, retrasos u obras.
              </div>
            ) : (
              <div className="space-y-2.5">
                {citizenReports.map((rep) => {
                  const cat = CITIZEN_REPORT_CATEGORIES[rep.category];
                  const expired = isReportExpired(rep);
                  return (
                    <div
                      key={rep.id}
                      className={`rounded-2xl border p-4 space-y-2.5 transition-opacity ${
                        expired
                          ? 'opacity-65 bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                          : `${cat.bgClass} ${cat.borderClass}`
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0 shadow-sm"
                            style={{ backgroundColor: cat.color }}
                            dangerouslySetInnerHTML={{
                              __html: `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">${cat.svgPath}</svg>`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                {cat.label}
                              </span>
                              {rep.routeCode && (
                                <button
                                  type="button"
                                  onClick={() => onSelectRoute(rep.routeCode)}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white cursor-pointer"
                                  style={{
                                    backgroundColor:
                                      ROUTE_BY_CODE[rep.routeCode]?.color ?? '#059669',
                                  }}
                                >
                                  {rep.routeCode}
                                </button>
                              )}
                              {expired && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                                  Expirado / antiguo
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono-num">
                              {formatReportClock(rep.createdAt)} · {formatReportAge(rep.createdAt)}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onFocusCoords([rep.lat, rep.lng], `Reporte: ${cat.label}`)
                          }
                          className="h-8 px-3 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          Ver en mapa
                        </button>
                      </div>

                      {rep.note && (
                        <p className="text-xs text-slate-800 dark:text-slate-100 leading-snug">
                          {rep.note}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          aria-pressed={rep.userVote === 'active'}
                          onClick={() => onVoteReport(rep.id, 'active')}
                          className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                            rep.userVote === 'active'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border-slate-200/90 dark:border-slate-700 hover:border-emerald-500'
                          }`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          Sigue activo ({rep.activeVotes})
                        </button>
                        <button
                          type="button"
                          aria-pressed={rep.userVote === 'resolved'}
                          onClick={() => onVoteReport(rep.id, 'resolved')}
                          className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                            rep.userVote === 'resolved'
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white border-slate-200/90 dark:border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Ya se resolvió ({rep.resolvedVotes})
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Catálogo y Anuncio de Rutas
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 mt-0.5">
                Consulta las {ROUTE_CATALOG.length} rutas del sistema, su orden de paradas, horario de corridas y audio descriptivo.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={routeQuery}
                onChange={(e) => setRouteQuery(e.target.value)}
                placeholder="Buscar ruta por código, nombre o colonia (ej. TR1, AL07, SU01, TRAN01, TACO01, Tacoaleche)..."
                className="w-full h-11 pl-10 pr-3.5 text-sm border border-slate-200/90 dark:border-slate-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500/35 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 transition-all"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCatFilter('todas')}
                className={`btn-3d px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer border-b-[3px] ${
                  catFilter === 'todas'
                    ? 'bg-[#0F172A] dark:bg-[#FACC15] text-white dark:text-[#0F172A] border-slate-700 dark:border-amber-600 shadow-md'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-2 border-slate-200 border-b-slate-300 dark:border-slate-700'
                }`}
              >
                Todas ({ROUTE_CATALOG.length})
              </button>
              {(['troncal', 'alimentadora', 'aeropuerto', 'suburbana'] as RouteCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`btn-3d px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 border-b-[3px] ${
                    catFilter === cat
                      ? cat === 'troncal'
                        ? 'bg-[#16A34A] text-white border-emerald-900 shadow-md'
                        : cat === 'alimentadora'
                          ? 'bg-[#EC4899] text-white border-pink-900 shadow-md'
                          : cat === 'suburbana'
                            ? 'bg-[#2563EB] text-white border-blue-900 shadow-md'
                            : 'bg-[#0F172A] text-[#FACC15] border-slate-700 shadow-md'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-2 border-slate-200 border-b-slate-300 dark:border-slate-700'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-white/60"
                    style={{
                      backgroundColor:
                        cat === 'alimentadora'
                          ? '#DB2777'
                          : cat === 'troncal'
                            ? '#16A34A'
                            : cat === 'suburbana'
                              ? '#2563EB'
                              : '#111827',
                    }}
                  />
                  {CATEGORY_LABELS[cat].title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCatFilter('auxiliares')}
                className={`btn-3d px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 border-b-[3px] ${
                  catFilter === 'auxiliares'
                    ? 'bg-fuchsia-600 text-white border-fuchsia-900 shadow-md'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-2 border-slate-200 border-b-slate-300 dark:border-slate-700'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full inline-block bg-[#DB2777] border border-white/60" />
                Auxiliares (AL01–AL02)
              </button>
            </div>
          </div>

          {activeRouteMeta && (
            <div className="surface-card rounded-3xl border-2 border-emerald-500/80 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-[180px]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    Ruta enfocada en el mapa · {categoryLabel(activeRouteMeta.category)}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {activeRouteMeta.code} ·{' '}
                    {liveCorridas[activeRouteMeta.code]?.routeName || activeRouteMeta.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectRoute(null);
                    onSelectVariant('all');
                  }}
                  className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0 transition-colors"
                >
                  Mostrar red completa
                </button>
              </div>

              {activeRouteTracesCount > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Sentido:</span>
                  {(['all', 1, 2] as const).map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => onSelectVariant(v)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                        selectedVariant === v
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {v === 'all'
                        ? 'Ambos trazados'
                        : v === 1
                          ? 'Trazado 1 (Ida)'
                          : 'Trazado 2 (Vuelta)'}
                    </button>
                  ))}
                </div>
              )}

              <div className="max-h-48 overflow-y-auto border border-slate-200/80 dark:border-slate-700 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                {activeRouteStops.map(({ stopIdx, stop }, i) => (
                  <button
                    key={`${stop.code}-${i}`}
                    type="button"
                    onClick={() => onFocusStop(stopIdx)}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                  >
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono-num text-slate-400 mr-2">{i + 1}.</span>
                      {stop.name}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0 font-mono-num">
                      {stop.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {filteredRoutes.map((r) => {
              const live = liveCorridas[r.code];
              const freq = live?.frequencyMinutes ?? r.defaultFrequencyMin;
              const firstRun = live?.firstRun ?? r.firstRun;
              const lastRun = live?.lastRun ?? r.lastRun;
              const status = live?.status ?? 'normal';
              const statusMeta = STATUS_BADGE[status];
              const nextWait = getNextBusWaitEstimate(freq);
              const nowObj = new Date();
              const serviceNow = getRouteServiceStatus(
                firstRun,
                lastRun,
                nowObj.getHours() * 60 + nowObj.getMinutes()
              );
              const isSelected = selectedRouteCode === r.code;
              const displayName = live?.routeName || r.name;
              const speechId = `route-${r.code}`;
              const isSpeakingRoute = speakingId === speechId;

              return (
                <div
                  key={r.code}
                  className={`surface-card rounded-2xl p-4 space-y-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-900/8 ${
                    isSelected ? 'ring-2 ring-emerald-500 border-emerald-400' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1 basis-[190px]">
                      <span
                        className="px-2.5 py-1 rounded-full text-white text-xs font-bold shrink-0 shadow-sm"
                        style={{ backgroundColor: r.color }}
                      >
                        {r.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {displayName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {categoryLabel(r.category)}
                          {r.htmlGroup === 'Auxiliares' ? ' (Auxiliar)' : ''}
                          {' · '}Servicio gratuito
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${statusMeta.cls}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {r.corridorSummary}
                  </p>

                  {live?.note && (
                    <div className="text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200">
                      <b>Nota operativa:</b> {live.note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
                    <div className="flex flex-wrap items-center gap-2.5 text-slate-700 dark:text-slate-200 font-mono-num">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        Cada {freq} min (próximo ~{nextWait}m)
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {firstRun} – {lastRun}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-sans font-bold border ${
                          serviceNow.inService
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            serviceNow.inService ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        {serviceNow.statusLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          isSpeakingRoute
                            ? onStopSpeaking()
                            : onSpeakText(buildRouteSpeechText(r, live), speechId)
                        }
                        aria-label={
                          isSpeakingRoute
                            ? `Detener audio de ruta ${r.code}`
                            : `Escuchar ruta ${r.code}`
                        }
                        className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          isSpeakingRoute
                            ? 'bg-slate-900 dark:bg-emerald-500 text-white border-transparent'
                            : 'border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isSpeakingRoute ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        {isSpeakingRoute ? 'Detener' : 'Escuchar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRoute(isSelected ? null : r.code);
                          onSelectVariant('all');
                        }}
                        className="btn-3d h-9 px-3.5 rounded-full bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-[3px] border-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-sm shadow-emerald-500/25"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isSelected ? 'Ocultar foco' : 'Ver en mapa'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredRoutes.length === 0 && (
              <div className="surface-card rounded-3xl p-8 text-center text-sm text-slate-500 dark:text-slate-300">
                <MapPin className="w-5 h-5 mx-auto mb-1.5 text-slate-400" />
                No hay rutas que coincidan con tu búsqueda.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
