import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Eye,
  Info,
  MapPin,
  Search,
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
  CorridaRecord,
  CorridaStatus,
  RouteCategory,
} from '../types/transit';
import { categoryLabel, getNextBusWaitEstimate } from '../utils/fares';
import { getStopsForRoute, normalizeText } from '../utils/routing';

interface RoutesAndAlertsPanelProps {
  liveCorridas: Record<string, CorridaRecord>;
  announcements: AnnouncementRecord[];
  selectedRouteCode: string | null;
  selectedVariant: number | 'all';
  initialSection?: 'rutas' | 'avisos';
  onSelectRoute: (code: string | null) => void;
  onSelectVariant: (variant: number | 'all') => void;
  onFocusStop: (stopIdx: number) => void;
}

const STATUS_BADGE: Record<
  CorridaStatus,
  { label: string; cls: string }
> = {
  normal: { label: 'Normal', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  demora: { label: 'Con demora', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  desvio: { label: 'Desvío activo', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
  suspendida: { label: 'Suspendida', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
};

type RouteFilterKey = RouteCategory | 'auxiliares' | 'todas';

export function RoutesAndAlertsPanel({
  liveCorridas,
  announcements,
  selectedRouteCode,
  selectedVariant,
  initialSection = 'avisos',
  onSelectRoute,
  onSelectVariant,
  onFocusStop,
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

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex gap-1.5">
        <button
          type="button"
          onClick={() => setSection('avisos')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            section === 'avisos'
              ? 'bg-slate-900 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Avisos en Vivo ({announcements.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('rutas')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            section === 'rutas'
              ? 'bg-slate-900 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Rutas y Frecuencias ({ROUTE_CATALOG.length})
        </button>
      </div>

      {section === 'avisos' ? (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Avisos en Vivo y Tiempos de Paso
              </h2>
              <p className="text-xs text-slate-500">
                Reportes publicados por operación sobre obras, bloqueos, lluvia o retrasos momentáneos.
              </p>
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
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    severityFilter === key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-1.5">
              <Info className="w-6 h-6 text-emerald-600 mx-auto" />
              <div className="text-sm font-bold text-slate-900">
                Sin incidencias reportadas en este momento
              </div>
              <p className="text-xs text-slate-500">
                Las 22 rutas Troncales, Alimentadoras y Auxiliares operan con sus frecuencias habituales y servicio gratuito.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAnnouncements.map((a) => {
                const icon =
                  a.severity === 'critico' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : a.severity === 'demora' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  );
                return (
                  <div
                    key={a.id}
                    className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {icon}
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {a.title}
                          </div>
                          {a.colonia && (
                            <div className="text-[11px] text-slate-500">
                              Zona / Colonia: {a.colonia}
                            </div>
                          )}
                        </div>
                      </div>
                      {a.waitMinutes > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[11px] font-bold font-mono-num whitespace-nowrap shrink-0">
                          Pasan cada ~{a.waitMinutes} min
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      {a.message}
                    </p>

                    {a.affectedRoutes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] text-slate-500">Rutas:</span>
                        {a.affectedRoutes.map((code) => {
                          const meta = ROUTE_BY_CODE[code];
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => onSelectRoute(code)}
                              className="px-2 py-0.5 rounded text-[11px] font-bold text-white cursor-pointer"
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
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Catálogo y Anuncio de Rutas
              </h2>
              <p className="text-xs text-slate-500">
                Consulta las 22 rutas oficiales del sistema, su color identificador, horario de corridas y servicio gratuito.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={routeQuery}
                onChange={(e) => setRouteQuery(e.target.value)}
                placeholder="Buscar ruta por código, nombre o colonia (ej. TR1, AL07, AL14)..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCatFilter('todas')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  catFilter === 'todas'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Todas ({ROUTE_CATALOG.length})
              </button>
              {(['troncal', 'alimentadora'] as RouteCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                    catFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{
                      backgroundColor: cat === 'alimentadora' ? '#DB2777' : '#16A34A',
                    }}
                  />
                  {CATEGORY_LABELS[cat].title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCatFilter('auxiliares')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  catFilter === 'auxiliares'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full inline-block bg-[#DB2777]" />
                Auxiliares (AL01–AL02)
              </button>
            </div>
          </div>

          {activeRouteMeta && (
            <div className="bg-white border-2 border-slate-900 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Ruta enfocada en el mapa · {categoryLabel(activeRouteMeta.category)}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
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
                  className="px-2.5 py-1 rounded-md border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  Mostrar red completa
                </button>
              </div>

              {activeRouteTracesCount > 1 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600">Sentido:</span>
                  {(['all', 1, 2] as const).map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => onSelectVariant(v)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        selectedVariant === v
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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

              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {activeRouteStops.map(({ stopIdx, stop }, i) => (
                  <button
                    key={`${stop.code}-${i}`}
                    type="button"
                    onClick={() => onFocusStop(stopIdx)}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800">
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

          <div className="space-y-2.5">
            {filteredRoutes.map((r) => {
              const live = liveCorridas[r.code];
              const freq = live?.frequencyMinutes ?? r.defaultFrequencyMin;
              const firstRun = live?.firstRun ?? r.firstRun;
              const lastRun = live?.lastRun ?? r.lastRun;
              const status = live?.status ?? 'normal';
              const statusMeta = STATUS_BADGE[status];
              const nextWait = getNextBusWaitEstimate(freq);
              const isSelected = selectedRouteCode === r.code;
              const displayName = live?.routeName || r.name;

              return (
                <div
                  key={r.code}
                  className={`bg-white border rounded-xl p-3.5 space-y-2 transition-colors ${
                    isSelected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="px-2 py-1 rounded-md text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: r.color }}
                      >
                        {r.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 leading-snug">
                          {displayName}
                        </div>
                        <div className="text-[11px] text-slate-500">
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

                  <p className="text-xs text-slate-600">{r.corridorSummary}</p>

                  {live?.note && (
                    <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700">
                      <b>Nota operativa:</b> {live.note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-xs">
                    <div className="flex flex-wrap items-center gap-3 text-slate-700 font-mono-num">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        Cada {freq} min (próximo ~{nextWait}m)
                      </span>
                      <span className="text-slate-500">
                        {firstRun} – {lastRun}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRoute(isSelected ? null : r.code);
                        onSelectVariant('all');
                      }}
                      className="px-2.5 py-1 rounded-md bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {isSelected ? 'Ocultar foco' : 'Ver en mapa'}
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredRoutes.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
                <MapPin className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                No hay rutas que coincidan con tu búsqueda.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
