import { motion } from 'framer-motion';
import {
  Clock,
  MapPin,
  Mic,
  Navigation2,
  Search,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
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

const MUNICIPALITY_FALLBACK_COLOR: Record<string, string> = {
  Zacatecas: '#00B894',
  Guadalupe: '#EC4899',
  Morelos: '#7C3AED',
  Calera: '#0284C7',
  Trancoso: '#2563EB',
};

const MUNICIPALITY_ACTIVE_CLS: Record<string, string> = {
  Todas: 'bg-[#FACC15] text-[#0F172A] border-[#0F172A] border-b-4 shadow-md',
  Zacatecas: 'bg-[#00B894] text-white border-emerald-800 border-b-4 shadow-md shadow-emerald-600/35',
  Guadalupe: 'bg-[#EC4899] text-white border-pink-800 border-b-4 shadow-md shadow-pink-600/35',
  Morelos: 'bg-violet-600 text-white border-violet-900 border-b-4 shadow-md shadow-violet-600/35',
  Calera: 'bg-sky-500 text-white border-sky-800 border-b-4 shadow-md shadow-sky-600/35',
  Trancoso: 'bg-[#2563EB] text-white border-blue-900 border-b-4 shadow-md shadow-blue-600/35',
};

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
    <div className="space-y-6">
      {/* Vibrant Teal -> Emerald -> Indigo Hero Search Banner */}
      <section className="relative overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] bg-gradient-to-br from-teal-700 via-emerald-600 to-indigo-700 hero-geo-pattern text-white p-4 sm:p-10 shadow-[0_24px_50px_-16px_rgba(15,23,42,0.38)] border-2 border-white/25">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-[#FACC15]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-[#EC4899]/25 blur-3xl"
        />

        <div className="relative max-w-3xl mx-auto text-center space-y-4 sm:space-y-5">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1 rounded-full bg-white/15 border-2 border-white/25 backdrop-blur-md text-[10.5px] sm:text-[11px] font-bold text-white tracking-wide shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
              Cobertura Zacatecas – Guadalupe
            </span>
            <span className="sticker-tilt inline-flex items-center px-3 sm:px-3.5 py-1 rounded-xl bg-[#FACC15] text-[#0F172A] border-2 border-[#0F172A] shadow-[3px_3px_0px_#0F172A] text-[11px] sm:text-xs font-extrabold font-mono-num">
              {results.length} zona{results.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-5xl font-display font-extrabold tracking-tight text-white drop-shadow-sm">
              Colonias y Terminales
            </h2>
            <p className="text-xs sm:text-sm text-white/90 max-w-xl mx-auto leading-relaxed font-medium">
              Escribe el nombre de tu colonia para ver qué rutas pasan, ubicarla con &ldquo;Ver zona&rdquo; o escuchar la información por voz.
            </p>
          </div>

          <div className="max-w-2xl mx-auto flex gap-2 sm:gap-2.5 items-center pt-1">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 sm:w-5 sm:h-5 text-[#00B894] absolute left-3.5 sm:left-4.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="colonia-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ej. Colinas del Padre, Gavilanes, Terminal Zacatecas..."
                className="w-full h-12 sm:h-14 pl-10 sm:pl-12 pr-9 sm:pr-11 text-xs sm:text-sm font-medium rounded-full bg-white text-[#0F172A] placeholder:text-slate-400 shadow-2xl shadow-black/25 border-2 border-white/95 focus:outline-none focus:ring-4 focus:ring-[#FACC15]/70 transition-all"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpiar búsqueda de colonia"
                  className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 hover:text-[#0F172A] cursor-pointer p-1"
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
                className={`btn-3d h-12 w-12 sm:h-14 sm:w-auto px-0 sm:px-5 rounded-full border-b-4 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-xl ${
                  listeningMic
                    ? 'bg-gradient-to-r from-rose-500 to-[#F97316] text-white border-rose-900 shadow-rose-600/40'
                    : 'bg-gradient-to-r from-[#EC4899] to-fuchsia-500 text-white border-pink-800 shadow-pink-600/40'
                }`}
              >
                <Mic className="w-4.5 h-4.5" />
                <span className="hidden sm:inline">{listeningMic ? 'Escuchando...' : 'Voz'}</span>
              </button>
            )}
          </div>

          {micHint && (
            <p className="text-xs text-[#FACC15] font-bold">{micHint}</p>
          )}

          {/* Lively 3D Municipality Filter Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {['Todas', 'Zacatecas', 'Guadalupe', 'Morelos', 'Calera', 'Trancoso'].map((m) => {
              const active = municipality === m;
              return (
                <motion.button
                  key={m}
                  type="button"
                  whileHover={{ y: -2, scale: 1.04 }}
                  whileTap={{ y: 2, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  onClick={() => setMunicipality(m)}
                  className={`btn-3d px-4 py-1.5 rounded-full text-xs font-extrabold border-2 cursor-pointer ${
                    active
                      ? MUNICIPALITY_ACTIVE_CLS[m] ?? MUNICIPALITY_ACTIVE_CLS.Todas
                      : 'bg-white/15 hover:bg-white/25 text-white border-white/25 border-b-[3px] border-b-white/35 backdrop-blur-md'
                  }`}
                >
                  {m}
                </motion.button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Vibrant Playful Bento Grid */}
      {results.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {results.map((col, cardIdx) => {
            const nearest = getNearestStopForColonia(col);
            const speechId = `col-${col.id}`;
            const isSpeakingCol = speakingId === speechId;
            const isFocused = focusedColoniaId === col.id;
            const firstRouteColor = col.routes[0] ? ROUTE_BY_CODE[col.routes[0]]?.color : undefined;
            const accentHex =
              firstRouteColor ?? MUNICIPALITY_FALLBACK_COLOR[col.municipality] ?? '#00B894';

            return (
              <motion.article
                key={col.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -5 }}
                transition={{
                  type: 'spring',
                  stiffness: 380,
                  damping: 26,
                  delay: Math.min(cardIdx * 0.02, 0.2),
                }}
                className={`surface-card relative overflow-hidden rounded-[1.75rem] p-5 pt-6 flex flex-col h-full ${
                  isFocused
                    ? 'ring-3 ring-[#00B894] border-[#00B894] dark:border-teal-400'
                    : ''
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-0 h-2"
                  style={{
                    background: `linear-gradient(90deg, ${accentHex}, ${accentHex}cc, #00CEC9)`,
                  }}
                />

                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-white text-[10px] font-extrabold shadow-2xs"
                        style={{
                          backgroundColor:
                            MUNICIPALITY_FALLBACK_COLOR[col.municipality] ?? '#0F172A',
                        }}
                      >
                        <MapPin className="w-2.5 h-2.5" />
                        {col.municipality}
                      </span>
                    </div>
                    <h3 className="text-lg font-display font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug">
                      {col.name}
                    </h3>
                    {nearest && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                        Parada cercana:{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {nearest.stop.name}
                        </span>{' '}
                        <span className="font-mono-num font-bold text-[#00B894] dark:text-teal-300">
                          ({formatDistance(nearest.distanceMeters)})
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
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
                      title={isSpeakingCol ? 'Detener audio' : 'Escuchar información'}
                      className={`btn-3d h-9 w-9 rounded-xl inline-flex items-center justify-center border-2 border-b-[3px] cursor-pointer ${
                        isSpeakingCol
                          ? 'bg-[#EC4899] text-white border-pink-700 border-b-pink-900 shadow-sm'
                          : 'bg-fuchsia-50 dark:bg-slate-800 border-fuchsia-200 border-b-fuchsia-300 dark:border-slate-600 text-fuchsia-700 dark:text-fuchsia-300'
                      }`}
                    >
                      {isSpeakingCol ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerZona(col)}
                      aria-label={`Ver zona ${col.name} en el mapa`}
                      title="Ver zona en el mapa"
                      className="btn-3d h-9 px-2.5 rounded-xl bg-sky-50 dark:bg-slate-800 border-2 border-sky-200 border-b-[3px] border-b-sky-400 dark:border-slate-600 text-[#2563EB] dark:text-sky-300 hover:bg-[#2563EB] hover:text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span className="hidden xl:inline">Ver zona</span>
                    </button>
                  </div>
                </div>

                {/* Notes */}
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {col.notes}
                </p>

                {/* 3D Route Badges */}
                <div className="mt-4 space-y-2">
                  <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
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
                          className="btn-3d inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white border-b-[3px] border-black/30 shadow-sm cursor-pointer"
                          style={{
                            backgroundColor: meta.color,
                          }}
                        >
                          <span>{code}</span>
                          <span className="opacity-95 font-bold inline-flex items-center gap-0.5 font-mono-num">
                            <Clock className="w-2.5 h-2.5" />
                            {freq}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Aligned 3D Bottom Action Bar */}
                <div className="mt-auto pt-4">
                  <div className="grid grid-cols-2 gap-2 sm:gap-2.5 pt-3 border-t-2 border-dashed border-slate-200/80 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleUseColoniaAs(col, 'origin')}
                      className="btn-3d h-10 px-2 sm:px-3 rounded-2xl bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-4 border-emerald-800 text-white text-[11px] sm:text-xs font-extrabold whitespace-nowrap shadow-md shadow-emerald-600/25 inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer"
                    >
                      <Navigation2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Salir de aquí</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseColoniaAs(col, 'dest')}
                      className="btn-3d h-10 px-2 sm:px-3 rounded-2xl bg-gradient-to-r from-[#EC4899] to-rose-500 border-b-4 border-pink-800 text-white text-[11px] sm:text-xs font-extrabold whitespace-nowrap shadow-md shadow-pink-600/25 inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Ir hacia aquí</span>
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      ) : (
        <div className="surface-card rounded-[2rem] p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <p className="text-base font-display font-extrabold text-slate-900 dark:text-white">
            No encontramos colonias con ese nombre
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Prueba con &ldquo;Centro&rdquo;, &ldquo;Sauceda&rdquo;, &ldquo;Colinas&rdquo; o &ldquo;Gavilanes&rdquo;.
          </p>
        </div>
      )}
    </div>
  );
}
