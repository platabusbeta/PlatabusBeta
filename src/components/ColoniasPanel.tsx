import { Clock, MapPin, Navigation2, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import { ColoniaEntry, CorridaRecord } from '../types/transit';
import { categoryLabel } from '../utils/fares';
import { formatDistance, getNearestStopForColonia, searchColonias } from '../utils/routing';

interface ColoniasPanelProps {
  liveCorridas: Record<string, CorridaRecord>;
  onSelectRoute: (routeCode: string) => void;
  onFocusCoords: (coords: [number, number]) => void;
  onSetOriginFromColonia: (stopIdx: number) => void;
  onSetDestFromColonia: (stopIdx: number) => void;
}

export function ColoniasPanel({
  liveCorridas,
  onSelectRoute,
  onFocusCoords,
  onSetOriginFromColonia,
  onSetDestFromColonia,
}: ColoniasPanelProps) {
  const [query, setQuery] = useState('');
  const [municipality, setMunicipality] = useState<string>('Todas');

  const results = useMemo(() => {
    const matched = searchColonias(query);
    if (municipality === 'Todas') return matched;
    return matched.filter((c) => c.municipality === municipality);
  }, [query, municipality]);

  const handleUseColoniaAs = (col: ColoniaEntry, kind: 'origin' | 'dest') => {
    const nearest = getNearestStopForColonia(col);
    if (!nearest) return;
    if (kind === 'origin') {
      onSetOriginFromColonia(nearest.stopIdx);
    } else {
      onSetDestFromColonia(nearest.stopIdx);
    }
    onFocusCoords(PLATABUS_NETWORK.stops[nearest.stopIdx].ll);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Buscador por Colonia o Terminal
          </h2>
          <p className="text-xs text-slate-500">
            Escribe el nombre de tu colonia para ver qué rutas Alimentadoras, Auxiliares y Troncales pasan por ahí y cada cuánto circulan.
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            id="colonia-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej. Colinas del Padre, Gavilanes, Terminal Zacatecas, Siglo XXI..."
            className="w-full pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda de colonia"
              className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {['Todas', 'Zacatecas', 'Guadalupe'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMunicipality(m)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  municipality === m
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono-num text-slate-500">
            {results.length} zona{results.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="space-y-2.5">
        {results.map((col) => {
          const nearest = getNearestStopForColonia(col);
          return (
            <div
              key={col.id}
              className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{col.name}</h3>
                  <div className="text-[11px] font-medium text-slate-500">
                    {col.municipality}
                    {nearest && (
                      <span>
                        {' '}
                        · Parada cercana: {nearest.stop.name} (
                        {formatDistance(nearest.distanceMeters)})
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onFocusCoords(col.center)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Ver zona
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{col.notes}</p>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Rutas que pasan ({col.routes.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {col.routes.map((code) => {
                    const meta = ROUTE_BY_CODE[code];
                    if (!meta) return null;
                    const corrida = liveCorridas[code];
                    const freq = corrida?.frequencyMinutes ?? meta.defaultFrequencyMin;
                    const displayName = corrida?.routeName || meta.name;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onSelectRoute(code)}
                        title={`${displayName} (${categoryLabel(meta.category)}) - Toca para ver en el mapa`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
                        style={{ backgroundColor: meta.color }}
                      >
                        <span>{code}</span>
                        <span className="opacity-85 font-normal text-[11px]">
                          <Clock className="w-2.5 h-2.5 inline mr-0.5" />
                          {freq}m
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleUseColoniaAs(col, 'origin')}
                  className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Navigation2 className="w-3 h-3" />
                  Salir de aquí
                </button>
                <button
                  type="button"
                  onClick={() => handleUseColoniaAs(col, 'dest')}
                  className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                  Ir hacia aquí
                </button>
              </div>
            </div>
          );
        })}

        {results.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
            No encontramos colonias con ese nombre. Prueba con &ldquo;Centro&rdquo;,
            &ldquo;Sauceda&rdquo;, &ldquo;Colinas&rdquo; o &ldquo;Gavilanes&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
}
