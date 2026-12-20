import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Plane,
  Route as RouteIcon,
  Shuffle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_CATALOG } from '../data/platabusNetwork';
import { haversineMeters } from '../utils/routing';

interface QuickTripPreset {
  id: string;
  label: string;
  subtitle: string;
  originCode: string;
  destCode: string;
  routeHint: string;
  accentHex: string;
}

const QUICK_TRIPS: QuickTripPreset[] = [
  {
    id: 'centro-aero',
    label: 'Centro → Aeropuerto ZCL',
    subtitle: 'Plaza Bicentenario · Enlace SU01',
    originCode: 'EX-24',
    destCode: 'SU-AERO',
    routeHint: 'SU01',
    accentHex: '#111827',
  },
  {
    id: 'term-term',
    label: 'Terminal Zacatecas ↔ Guadalupe',
    subtitle: 'Corredor directo por Boulevard y Siglo XXI',
    originCode: 'TERM-HG',
    destCode: 'TERM-GPE',
    routeHint: 'TR1',
    accentHex: '#16A34A',
  },
  {
    id: 'centro-admva',
    label: 'Plaza Bicentenario → Ciudad Admva.',
    subtitle: 'Conexión poniente a dependencias',
    originCode: 'EX-24',
    destCode: 'PR-0297',
    routeHint: 'AL20',
    accentHex: '#DB2777',
  },
  {
    id: 'uaz-pin',
    label: 'Terminal Zacatecas → Parque Industrial',
    subtitle: 'Parada Sumar I en Calera',
    originCode: 'TERM-HG',
    destCode: 'SU-PIN',
    routeHint: 'SU01',
    accentHex: '#111827',
  },
];

interface NetworkFact {
  id: string;
  kicker: string;
  headline: string;
  detail: string;
  routeCode?: string;
}

function calcTraceKm(line: [number, number][]): number {
  let meters = 0;
  for (let i = 1; i < line.length; i++) {
    meters += haversineMeters(line[i - 1], line[i]);
  }
  return meters / 1000;
}

interface DynamicHighlightsBarProps {
  totalRoutes: number;
  totalStops: number;
  onQuickTrip: (originCode: string, destCode: string) => void;
  onPreviewRoute: (routeCode: string) => void;
  onExploreAllRoutes: () => void;
  onOpenColonias: () => void;
  onOpenTutorial: () => void;
}

export function DynamicHighlightsBar({
  totalRoutes,
  totalStops,
  onQuickTrip,
  onPreviewRoute,
  onExploreAllRoutes,
  onOpenColonias,
  onOpenTutorial,
}: DynamicHighlightsBarProps) {
  const facts = useMemo<NetworkFact[]>(() => {
    const kmByRoute = new Map<string, number>();
    let totalKm = 0;
    for (const tr of PLATABUS_NETWORK.traces) {
      const km = calcTraceKm(tr.line);
      totalKm += km;
      const prev = kmByRoute.get(tr.code) ?? 0;
      if (km > prev) kmByRoute.set(tr.code, km);
    }

    let longestCode = 'SU01';
    let longestKm = 0;
    kmByRoute.forEach((km, code) => {
      if (km > longestKm) {
        longestKm = km;
        longestCode = code;
      }
    });

    const alimentadorasCount = ROUTE_CATALOG.filter((r) => r.category === 'alimentadora').length;
    const officialStopsCount = PLATABUS_NETWORK.stops.filter((s) => s.official).length;

    return [
      {
        id: 'total-km',
        kicker: 'Cobertura real',
        headline: `${Math.round(totalKm)} km de trazados conectados`,
        detail: `Entre Zacatecas, Guadalupe, Morelos y Calera suman ${totalRoutes} rutas y ${totalStops.toLocaleString('es-MX')} paradas mapeadas.`,
        routeCode: 'TR1',
      },
      {
        id: 'longest',
        kicker: 'Recorrido más largo',
        headline: `${longestCode} recorre ${longestKm.toFixed(1)} km por sentido`,
        detail: 'Une la Terminal Zacatecas con el Parque Industrial de Calera y el Aeropuerto Internacional (ZCL).',
        routeCode: longestCode,
      },
      {
        id: 'electric',
        kicker: 'Flota eléctrica',
        headline: `${alimentadorasCount} rutas rosas dentro de colonias`,
        detail: 'Las unidades alimentadoras y auxiliares te acercan desde fraccionamientos al Boulevard sin costo de transbordo.',
        routeCode: 'AL21',
      },
      {
        id: 'official',
        kicker: 'Accesibilidad',
        headline: `${officialStopsCount} paraderos oficiales y 2 terminales`,
        detail: 'Las troncales TR1 y TR2 cuentan con portabicicletas frontal y acceso universal en sus terminales principales.',
        routeCode: 'TR2',
      },
    ];
  }, [totalRoutes, totalStops]);

  const [factIdx, setFactIdx] = useState(0);
  const currentFact = facts[factIdx % facts.length];

  const handleNextFact = () => setFactIdx((prev) => (prev + 1) % facts.length);
  const handlePrevFact = () => setFactIdx((prev) => (prev - 1 + facts.length) % facts.length);
  const handleRandomTrip = () => {
    const pick = QUICK_TRIPS[Math.floor(Math.random() * QUICK_TRIPS.length)];
    if (pick) onQuickTrip(pick.originCode, pick.destCode);
  };

  return (
    <div className="max-w-[1480px] w-full mx-auto px-3 sm:px-6 pb-8 pt-2 space-y-4">
      {/* Clean Hairline KPI Strip (Single-Elevation, Zero Pills) */}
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

      {/* Interactive Quick Trips + Network Discovery Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4 items-stretch">
        {/* Quick 1-click trips */}
        <section
          aria-label="Viajes rápidos sugeridos"
          className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0D1B26] p-5 flex flex-col justify-between gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0B1F2E] dark:text-white">
                Viajes rápidos en un clic
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Prueba un trayecto popular y mira el recorrido animado en el mapa.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRandomTrip}
              className="px-3 py-1.5 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] hover:bg-[#EDF2F2] dark:hover:bg-[#132635] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Sorpréndeme
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {QUICK_TRIPS.map((trip) => {
              const Icon = trip.routeHint === 'SU01' ? Plane : trip.routeHint === 'TR1' ? RouteIcon : MapPin;
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => onQuickTrip(trip.originCode, trip.destCode)}
                  className="text-left p-3.5 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] hover:border-slate-400 dark:hover:border-zinc-600 bg-[#F4F7F7]/60 dark:bg-[#10202D]/40 hover:bg-white dark:hover:bg-[#132635] transition-all duration-150 hover:-translate-y-0.5 cursor-pointer group flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-semibold text-[#0B1F2E] dark:text-white truncate">
                      {trip.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {trip.subtitle}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <span
                      className="text-[11px] font-semibold font-mono-num"
                      style={{ color: trip.accentHex === '#111827' ? undefined : trip.accentHex }}
                    >
                      {trip.routeHint}
                    </span>
                    <Icon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-[#0B1F2E] dark:group-hover:text-white transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Interactive Rotating Network Facts */}
        <section
          aria-label="Datos interactivos de la red PlataBús"
          className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl bg-white dark:bg-[#0D1B26] p-5 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ¿Sabías que? · {factIdx + 1} / {facts.length}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevFact}
                aria-label="Dato anterior"
                className="w-8 h-8 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] hover:bg-[#EDF2F2] dark:hover:bg-[#132635] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextFact}
                aria-label="Siguiente dato"
                className="w-8 h-8 rounded-xl border border-[#E2EAEA] dark:border-[#1E3240] hover:bg-[#EDF2F2] dark:hover:bg-[#132635] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div key={currentFact.id} className="platabus-panel-in space-y-1.5">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {currentFact.kicker}
            </div>
            <h3 className="text-lg font-semibold tracking-tight text-[#0B1F2E] dark:text-white leading-snug">
              {currentFact.headline}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {currentFact.detail}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EDF2F2] dark:border-[#1E3240]/80">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Elegir dato">
              {facts.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={i === factIdx}
                  aria-label={`Ver dato ${i + 1}`}
                  onClick={() => setFactIdx(i)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    i === factIdx
                      ? 'w-5 bg-[#00736B] dark:bg-[#00736B]'
                      : 'w-1.5 bg-slate-300 dark:bg-zinc-700 hover:bg-slate-400 dark:hover:bg-zinc-500'
                  }`}
                />
              ))}
            </div>

            {currentFact.routeCode && (
              <button
                type="button"
                onClick={() => onPreviewRoute(currentFact.routeCode!)}
                className="text-xs font-semibold text-[#0B1F2E] dark:text-white hover:underline underline-offset-4 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5" />
                Ver {currentFact.routeCode} en mapa
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
