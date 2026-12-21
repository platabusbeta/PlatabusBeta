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
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700',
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
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSection('avisos')}
          className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-xl text-xs font-semibold text-center leading-tight cursor-pointer transition-colors ${
            section === 'avisos'
              ? 'bg-[#00736B] text-white'
              : 'text-slate-700 dark:text-slate-200 hover:bg-[#EDF2F2] dark:hover:bg-[#132635]'
          }`}
        >
          Avisos en Vivo ({announcements.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('rutas')}
          className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-xl text-xs font-semibold text-center leading-tight cursor-pointer transition-colors ${
            section === 'rutas'
              ? 'bg-[#00736B] text-white'
              : 'text-slate-700 dark:text-slate-200 hover:bg-[#EDF2F2] dark:hover:bg-[#132635]'
          }`}
        >
          Rutas y Frecuencias ({ROUTE_CATALOG.length})
        </button>
      </div>

      {section === 'avisos' ? (
        <div className="space-y-3">
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white">
                  Avisos en Vivo y Tiempos de Paso
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-300">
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
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isReadingAlerts
                    ? 'bg-[#00736B] text-white border-[#00736B] dark:border-teal-400'
                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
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
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['todas', 'Todos'],
                  ['critico', 'Crítico'],
                  ['demora', 'Demora'],
                  ['info', 'Informativo'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSeverityFilter(key)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer ${
                    severityFilter === key
                      ? 'bg-[#00736B] text-white'
                      : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 text-center space-y-1.5">
              <Info className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <div className="text-sm font-bold text-[#0B1F2E] dark:text-white">
                Sin incidencias reportadas en este momento
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Las {ROUTE_CATALOG.length} rutas Troncales, Alimentadoras, Auxiliares, Aeropuerto y Suburbanas operan con sus frecuencias habituales y servicio gratuito.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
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
                  ? 'bg-rose-50 dark:bg-rose-950/75 border-2 border-rose-500 dark:border-rose-400'
                  : isDelay
                    ? 'bg-amber-50 dark:bg-amber-950/70 border-2 border-amber-500 dark:border-amber-400'
                    : 'bg-sky-50 dark:bg-sky-950/70 border-2 border-sky-500 dark:border-sky-400';
                const sevTagCls = isCrit
                  ? 'platabus-alert-blink bg-rose-600 text-white'
                  : isDelay
                    ? 'bg-amber-600 text-white'
                    : 'bg-sky-600 text-white';
                const sevLabel = isCrit ? 'CRÍTICO' : isDelay ? 'DEMORA' : 'INFO';
                return (
                  <div
                    key={a.id}
                    className={`${cardCls} rounded-xl p-3.5 space-y-2`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0 flex-1 basis-[180px]">
                        {icon}
                        <div>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide mb-1 ${sevTagCls}`}
                          >
                            {sevLabel}
                          </span>
                          <div className="text-sm font-extrabold text-[#0B1F2E] dark:text-white">
                            {a.title}
                          </div>
                          {a.colonia && (
                            <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                              Zona / Colonia: {a.colonia}
                            </div>
                          )}
                        </div>
                      </div>
                      {a.waitMinutes > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#00736B] text-white text-[11px] font-extrabold font-mono-num whitespace-nowrap shrink-0">
                          Pasan cada ~{a.waitMinutes} min
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-medium text-[#0B1F2E] dark:text-zinc-100 leading-relaxed">
                      {a.message}
                    </p>

                    {a.affectedRoutes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Rutas:</span>
                        {a.affectedRoutes.map((code) => {
                          const meta = ROUTE_BY_CODE[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => onSelectRoute(code)}
                              className="px-2 py-0.5 rounded text-[11px] font-extrabold text-white border border-black/15 dark:border-zinc-400/70 cursor-pointer hover:opacity-90"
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
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
                  <Megaphone className="w-4 h-4 text-[#00736B] dark:text-teal-400 shrink-0" />
                  Alertas ciudadanas ({citizenReports.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-300 mt-0.5">
                  Reportes compartidos desde el mapa (guardados temporalmente en este dispositivo).
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReportModal}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#00736B] hover:bg-[#005F58] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Reportar incidente
              </button>
            </div>

            {citizenReports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DCE6E6] dark:border-[#243B4B] bg-[#F8FAFA] dark:bg-[#10202D] p-4 text-center text-xs text-slate-500 dark:text-slate-300">
                Aún no hay reportes ciudadanos registrados. Usa &ldquo;Reportar incidente&rdquo; para avisar sobre desvíos, retrasos u obras.
              </div>
            ) : (
              <div className="space-y-2">
                {citizenReports.map((rep) => {
                  const cat = CITIZEN_REPORT_CATEGORIES[rep.category];
                  const expired = isReportExpired(rep);
                  return (
                    <div
                      key={rep.id}
                      className={`rounded-xl border p-3 space-y-2 transition-opacity ${
                        expired
                          ? 'opacity-65 bg-[#F8FAFA] dark:bg-[#10202D]/60 border-slate-200 dark:border-slate-700'
                          : `${cat.bgClass} ${cat.borderClass}`
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-full text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: cat.color }}
                            dangerouslySetInnerHTML={{
                              __html: `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">${cat.svgPath}</svg>`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-[#0B1F2E] dark:text-white">
                                {cat.label}
                              </span>
                              {rep.routeCode && (
                                <button
                                  type="button"
                                  onClick={() => onSelectRoute(rep.routeCode)}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white cursor-pointer"
                                  style={{
                                    backgroundColor:
                                      ROUTE_BY_CODE[rep.routeCode]?.color ?? '#00736B',
                                  }}
                                >
                                  {rep.routeCode}
                                </button>
                              )}
                              {expired && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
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
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#F4F7F7]"
                        >
                          <MapPin className="w-3 h-3 text-[#00736B] dark:text-teal-400" />
                          Ver en mapa
                        </button>
                      </div>

                      {rep.note && (
                        <p className="text-xs text-[#0B1F2E] dark:text-slate-100 leading-snug">
                          {rep.note}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          aria-pressed={rep.userVote === 'active'}
                          onClick={() => onVoteReport(rep.id, 'active')}
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                            rep.userVote === 'active'
                              ? 'bg-[#00736B] text-white border-[#00736B]'
                              : 'bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#243B4B] hover:border-[#00736B]'
                          }`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          Sigue activo ({rep.activeVotes})
                        </button>
                        <button
                          type="button"
                          aria-pressed={rep.userVote === 'resolved'}
                          onClick={() => onVoteReport(rep.id, 'resolved')}
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                            rep.userVote === 'resolved'
                              ? 'bg-slate-700 text-white border-slate-700'
                              : 'bg-white dark:bg-[#0D1B26] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#243B4B] hover:border-slate-500'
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
        <div className="space-y-3">
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white">
                Catálogo y Anuncio de Rutas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                Consulta las {ROUTE_CATALOG.length} rutas del sistema, su orden de paradas, horario de corridas y audio descriptivo.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={routeQuery}
                onChange={(e) => setRouteQuery(e.target.value)}
                placeholder="Buscar ruta por código, nombre o colonia (ej. TR1, AL07, SU01, TRAN01, TACO01, Tacoaleche)..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00736B]/30 dark:focus:ring-teal-400/40 bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCatFilter('todas')}
                className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer ${
                  catFilter === 'todas'
                    ? 'bg-[#00736B] text-white'
                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                }`}
              >
                Todas ({ROUTE_CATALOG.length})
              </button>
              {(['troncal', 'alimentadora', 'aeropuerto', 'suburbana'] as RouteCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                    catFilter === cat
                      ? 'bg-[#00736B] text-white'
                      : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-black/20 dark:border-zinc-400/70"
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
                className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  catFilter === 'auxiliares'
                    ? 'bg-[#00736B] text-white'
                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full inline-block bg-[#DB2777]" />
                Auxiliares (AL01–AL02)
              </button>
            </div>
          </div>

          {activeRouteMeta && (
            <div className="bg-white dark:bg-[#0D1B26] border-2 border-[#00736B] dark:border-teal-400 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-[180px]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Ruta enfocada en el mapa · {categoryLabel(activeRouteMeta.category)}
                  </div>
                  <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">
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
                  className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] text-xs font-medium text-slate-700 dark:text-white hover:bg-[#EDF2F2] dark:hover:bg-[#172C3D] cursor-pointer shrink-0"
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
                      className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer ${
                        selectedVariant === v
                          ? 'bg-[#00736B] text-white'
                          : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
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

              <div className="max-h-48 overflow-y-auto border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl divide-y divide-[#EDF2F2] dark:divide-[#1E3240]">
                {activeRouteStops.map(({ stopIdx, stop }, i) => (
                  <button
                    key={`${stop.code}-${i}`}
                    type="button"
                    onClick={() => onFocusStop(stopIdx)}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#F4F7F7] dark:hover:bg-[#132635] flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="truncate font-medium text-[#0B1F2E] dark:text-zinc-100">
                      <span className="font-mono-num text-slate-400 dark:text-slate-400 mr-2">{i + 1}.</span>
                      {stop.name}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-400 shrink-0 font-mono-num">
                      {stop.code}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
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
                  className={`bg-white dark:bg-[#0D1B26] border rounded-xl p-3.5 space-y-2 transition-colors ${
                    isSelected
                      ? 'border-[#00736B] dark:border-teal-400 ring-1 ring-[#00736B] dark:ring-teal-400'
                      : 'border-[#E2EAEA] dark:border-[#1E3240]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1 basis-[190px]">
                      <span
                        className="px-2 py-1 rounded-xl text-white border border-black/15 dark:border-zinc-400/70 text-xs font-bold shrink-0"
                        style={{ backgroundColor: r.color }}
                      >
                        {r.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0B1F2E] dark:text-white leading-snug">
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
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${statusMeta.cls}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">{r.corridorSummary}</p>

                  {live?.note && (
                    <div className="text-xs bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl px-2.5 py-1.5 text-slate-700 dark:text-slate-200">
                      <b>Nota operativa:</b> {live.note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EDF2F2] dark:border-[#1E3240] text-xs">
                    <div className="flex flex-wrap items-center gap-2.5 text-slate-700 dark:text-slate-200 font-mono-num">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        Cada {freq} min (próximo ~{nextWait}m)
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {firstRun} – {lastRun}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-sans font-bold border ${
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
                        className={`px-2 py-1 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          isSpeakingRoute
                            ? 'bg-[#00736B] text-white border-[#00736B] dark:border-teal-400'
                            : 'border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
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
                        className="px-2.5 py-1 rounded-xl bg-[#00736B] text-white hover:bg-[#005F58] dark:hover:bg-[#008C82] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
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
              <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 text-center text-sm text-slate-500 dark:text-slate-300">
                <MapPin className="w-5 h-5 mx-auto mb-1 text-slate-400 dark:text-slate-400" />
                No hay rutas que coincidan con tu búsqueda.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
