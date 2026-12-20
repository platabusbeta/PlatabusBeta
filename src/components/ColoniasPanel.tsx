import { Clock, MapPin, Mic, Navigation2, Search, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import { ColoniaEntry, CorridaRecord } from '../types/transit';
import { categoryLabel } from '../utils/fares';
import { formatDistance, getNearestStopForColonia, searchColonias } from '../utils/routing';
import {
  buildColoniaSpeechText,
  isVoiceInputSupported,
  listenForSpanishQuery,
} from '../utils/speech';

interface ColoniasPanelProps {
  liveCorridas: Record<string, CorridaRecord>;
  onSelectRoute: (routeCode: string) => void;
  onFocusZone: (coords: [number, number], label: string) => void;
  onSetOriginFromColonia: (stopIdx: number) => void;
  onSetDestFromColonia: (stopIdx: number) => void;
  onSpeakText: (text: string, id: string) => void;
  onStopSpeaking: () => void;
  speakingId: string | null;
}

export function ColoniasPanel({
  liveCorridas,
  onSelectRoute,
  onFocusZone,
  onSetOriginFromColonia,
  onSetDestFromColonia,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: ColoniasPanelProps) {
  const [query, setQuery] = useState('');
  const [municipality, setMunicipality] = useState<string>('Todas');
  const [focusedColoniaId, setFocusedColoniaId] = useState<string | null>(null);
  const [listeningMic, setListeningMic] = useState(false);
  const [micHint, setMicHint] = useState<string | null>(null);
  const stopListeningRef = useRef<(() => void) | null>(null);

  const voiceInputAvailable = useMemo(() => isVoiceInputSupported(), []);

  useEffect(() => {
    return () => {
      stopListeningRef.current?.();
    };
  }, []);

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
    onFocusZone(PLATABUS_NETWORK.stops[nearest.stopIdx].ll, nearest.stop.name);
  };

  const handleVerZona = (col: ColoniaEntry) => {
    setFocusedColoniaId(col.id);
    onFocusZone(col.center, col.name);
  };

  const handleStartMic = () => {
    if (listeningMic) {
      stopListeningRef.current?.();
      setListeningMic(false);
      return;
    }
    setMicHint(null);
    setListeningMic(true);
    stopListeningRef.current = listenForSpanishQuery(
      (spoken) => setQuery(spoken),
      () => setListeningMic(false),
      (errMsg) => setMicHint(errMsg)
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
        <div>
          <h2 className="text-base font-bold text-[#0B1F2E] dark:text-white">
            Buscador por Colonia o Terminal
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-300">
            Escribe el nombre de tu colonia para ver qué rutas pasan, ubicarla con &ldquo;Ver zona&rdquo; o escuchar la información por voz.
          </p>
        </div>

        <div className="flex gap-1.5 items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-2.5" />
            <input
              id="colonia-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej. Colinas del Padre, Gavilanes, Terminal Zacatecas..."
              className="w-full pl-9 pr-8 py-2 text-sm border border-[#DCE6E6] dark:border-[#243B4B] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00736B]/30 dark:focus:ring-teal-400/40 bg-white dark:bg-[#07121A] text-[#0B1F2E] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda de colonia"
                className="absolute right-2.5 top-2 text-xs text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
          {voiceInputAvailable && (
            <button
              type="button"
              onClick={handleStartMic}
              aria-label={listeningMic ? 'Detener micrófono de colonia' : 'Buscar colonia por voz'}
              title="Buscar colonia hablando"
              className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                listeningMic
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-[#EDF2F2] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span className="hidden sm:inline">{listeningMic ? 'Escuchando...' : 'Voz'}</span>
            </button>
          )}
        </div>

        {micHint && (
          <p className="text-xs text-amber-800 dark:text-amber-300">{micHint}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {['Todas', 'Zacatecas', 'Guadalupe', 'Morelos', 'Calera', 'Trancoso'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMunicipality(m)}
                className={`px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                  municipality === m
                    ? 'bg-[#00736B] text-white'
                    : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
            {results.length} zona{results.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="space-y-2.5">
        {results.map((col) => {
          const nearest = getNearestStopForColonia(col);
          const speechId = `col-${col.id}`;
          const isSpeakingCol = speakingId === speechId;
          const isFocused = focusedColoniaId === col.id;
          return (
            <div
              key={col.id}
              className={`bg-white dark:bg-[#0D1B26] border rounded-xl p-3.5 space-y-2.5 transition-colors ${
                isFocused
                  ? 'border-[#00736B] dark:border-teal-400 ring-1 ring-[#00736B] dark:ring-teal-400'
                  : 'border-[#E2EAEA] dark:border-[#1E3240]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-[170px]">
                  <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white">{col.name}</h3>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-300">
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
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (isSpeakingCol) {
                        onStopSpeaking();
                      } else {
                        onSpeakText(
                          buildColoniaSpeechText(
                            col,
                            nearest?.stop.name ?? null,
                            nearest?.distanceMeters ?? null,
                            liveCorridas,
                            ROUTE_BY_CODE
                          ),
                          speechId
                        );
                      }
                    }}
                    aria-label={
                      isSpeakingCol
                        ? `Detener audio de ${col.name}`
                        : `Escuchar información de ${col.name}`
                    }
                    className={`px-2 py-1 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                      isSpeakingCol
                        ? 'bg-[#00736B] text-white border-[#00736B] dark:border-teal-400'
                        : 'border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#172C3D]'
                    }`}
                  >
                    {isSpeakingCol ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>{isSpeakingCol ? 'Detener' : 'Escuchar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerZona(col)}
                    aria-label={`Ver zona ${col.name} en el mapa`}
                    className="px-2.5 py-1 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-[#F4F7F7] dark:bg-[#10202D] hover:bg-[#EDF2F2] dark:hover:bg-[#172C3D] text-xs font-semibold text-[#0B1F2E] dark:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Ver zona
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{col.notes}</p>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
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
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold text-white border border-black/15 dark:border-zinc-400/70 cursor-pointer transition-opacity hover:opacity-90"
                        style={{ backgroundColor: meta.color }}
                      >
                        <span>{code}</span>
                        <span className="opacity-90 font-normal text-[11px]">
                          <Clock className="w-2.5 h-2.5 inline mr-0.5" />
                          {freq}m
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1.5 border-t border-[#EDF2F2] dark:border-[#1E3240]">
                <button
                  type="button"
                  onClick={() => handleUseColoniaAs(col, 'origin')}
                  className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Navigation2 className="w-3 h-3" />
                  Salir de aquí
                </button>
                <button
                  type="button"
                  onClick={() => handleUseColoniaAs(col, 'dest')}
                  className="px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                  Ir hacia aquí
                </button>
              </div>
            </div>
          );
        })}

        {results.length === 0 && (
          <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-6 text-center text-sm text-slate-500 dark:text-slate-300">
            No encontramos colonias con ese nombre. Prueba con &ldquo;Centro&rdquo;,
            &ldquo;Sauceda&rdquo;, &ldquo;Colinas&rdquo; o &ldquo;Gavilanes&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
}
