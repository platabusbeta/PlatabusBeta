import {
  ArrowRight,
  Bus,
  CheckCircle2,
  Map,
  Phone,
  Repeat,
  ShieldCheck,
  TicketCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface TutorialPanelProps {
  onGoToPlanner: () => void;
  onGoToColonias: () => void;
  onSpeakText?: (text: string, id: string) => void;
  onStopSpeaking?: () => void;
  speakingId?: string | null;
}

const TUTORIAL_SPEECH =
  'Tutorial de PlataBús Line. El sistema organiza el transporte gratuito de Zacatecas y Guadalupe con dos tipos de rutas y dos terminales oficiales. ' +
  'Primero: Las rutas color rosa son alimentadoras y auxiliares; entran a las colonias y tienen puntos rosa de parada. ' +
  'Segundo: Las rutas color verde son troncales; circulan por el Boulevard principal con mayor frecuencia. ' +
  'Tercero: Los cuadros negros con letra T son las terminales oficiales en Hospital General Zacatecas y en Vialidad Siglo veintiuno Guadalupe. ' +
  'Para usar la aplicación sin leer, activa el botón Modo Voz arriba y toca cualquier botón con icono de bocina para escuchar avisos, colonias, rutas y los pasos de tu viaje.';

export function TutorialPanel({
  onGoToPlanner,
  onGoToColonias,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: TutorialPanelProps) {
  const isPlaying = speakingId === 'tutorial-guide';

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Tutorial: ¿Cómo funciona el sistema PlataBús Line?
          </h2>
          {onSpeakText && (
            <button
              type="button"
              onClick={() =>
                isPlaying ? onStopSpeaking?.() : onSpeakText(TUTORIAL_SPEECH, 'tutorial-guide')
              }
              aria-label={isPlaying ? 'Detener audio del tutorial' : 'Escuchar tutorial por voz'}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                isPlaying
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                  : 'bg-slate-100 dark:bg-zinc-900 text-slate-900 dark:text-white border-slate-300 dark:border-zinc-600 hover:bg-slate-200 dark:hover:bg-zinc-800'
              }`}
            >
              {isPlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {isPlaying ? 'Detener audio' : 'Escuchar tutorial'}
            </button>
          )}
        </div>
        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
          PlataBús organiza el transporte público de Zacatecas y Guadalupe mediante un modelo integrado de <b>2 tipos de rutas</b> (Troncales Verdes y Alimentadoras/Auxiliares Rosas) conectadas en <b>2 Terminales Oficiales</b>.
        </p>
      </div>

      {/* 1. Los 2 tipos de rutas y Terminales */}
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          1. Identifica las rutas y terminales por su símbolo
        </h3>

        <div className="space-y-2.5">
          {/* Alimentadora / Auxiliar */}
          <div className="border border-slate-200 dark:border-zinc-700 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#DB2777] text-white flex items-center justify-center shrink-0 font-bold text-xs">
              AL
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Alimentadoras y Auxiliares — Color Rosa
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                Entran a las <b>colonias, barrios y fraccionamientos</b> (Auxiliares AL01–AL02 y Alimentadoras AL03–AL20: Colinas del Padre, Villas del Padre, El Orito, Bracho, Sauceda, San Ramón, La Zacatecana, Ciudad Administrativa, etc.). En el mapa verás sus <b>puntos rosa de parada</b>.
              </p>
            </div>
          </div>

          {/* Troncal */}
          <div className="border border-slate-200 dark:border-zinc-700 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0 font-bold text-xs">
              TR
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Rutas Troncales — Color Verde
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                Circulan <b>sobre el eje del Boulevard</b> (TR1 Zacatecas–Guadalupe y TR2 Guadalupe–Cieneguillas). Son las de mayor frecuencia (cada 8–12 min) y conectan los puntos principales de la zona metropolitana.
              </p>
            </div>
          </div>

          {/* Terminales */}
          <div className="border border-slate-200 dark:border-zinc-700 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black flex items-center justify-center shrink-0 font-extrabold text-sm">
              T
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Terminales Oficiales — Símbolo T
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                <b>Poniente:</b> Terminal Zacatecas (junto al Hospital General &ldquo;Luz González Cosío&rdquo;).{' '}
                <b>Oriente:</b> Terminal Guadalupe en Avenida (Vialidad) Siglo XXI, C.P. 98615.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cómo hacer un viaje con transbordo */}
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Repeat className="w-4 h-4 text-slate-700 dark:text-zinc-300" />
          2. ¿Cómo funciona un viaje con transbordo?
        </h3>
        <div className="grid grid-cols-1 gap-2 text-xs text-slate-700 dark:text-zinc-200">
          <div className="bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg p-2.5 flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#DB2777] text-white font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <div>
              <b>Sales de tu colonia:</b> Tomas una <b>Alimentadora o Auxiliar Rosa</b> en cualquiera de sus puntos rosa de parada.
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg p-2.5 flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <div>
              <b>Transbordas al Boulevard o Terminal:</b> Bajas en una estación oficial (ej. Tres Cruces, González Ortega, Sauceda o cualquiera de las 2 Terminales) y abordas la <b>Troncal Verde</b> sin costo.
            </div>
          </div>
        </div>
      </div>

      {/* 3. Cómo usar la aplicación */}
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Map className="w-4 h-4 text-slate-700 dark:text-zinc-300" />
          3. Cómo usar esta herramienta paso a paso
        </h3>
        <ul className="space-y-2 text-xs text-slate-700 dark:text-zinc-200">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <b>Planeador:</b> Escribe el nombre de tu colonia, terminal o parada en Origen y Destino (o usa <i>Mi ubicación GPS</i>) y presiona <i>Calcular mejor ruta</i>. Verás las calles exactas para caminar.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <b>Colonias y Modo Voz:</b> Busca tu colonia para ver qué rutas pasan cerca, ubicar la zona en el mapa o activar el <b>Modo Voz</b> si prefieres escuchar toda la información sin leer.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <b>Contraste Blanco / Negro y Sugerencias:</b> Cambia entre pantalla blanca o negra en el botón superior de Contraste y usa el <i>Buzón de Sugerencias</i> para proponer mejoras.
            </span>
          </li>
        </ul>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={onGoToPlanner}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Ir al Planeador <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onGoToColonias}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-slate-800 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Buscar mi Colonia <Bus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4. Servicio Gratuito y Atención */}
      <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 rounded-xl p-4 space-y-2.5 text-xs text-slate-700 dark:text-zinc-200">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <TicketCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          4. Servicio gratuito y atención ciudadana
        </h3>
        <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 rounded-lg p-3 space-y-1">
          <div className="font-bold text-emerald-900 dark:text-emerald-200">
            Acceso gratuito en toda la red ($0.00 MXN)
          </div>
          <div className="text-emerald-900 dark:text-emerald-300">
            Actualmente el servicio PlataBús es <b>completamente gratuito</b> en todas sus 22 rutas Troncales, Alimentadoras y Auxiliares, incluyendo transbordos entre líneas.
          </div>
        </div>
        <div className="bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg p-2.5 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-700 dark:text-zinc-300 shrink-0 mt-0.5" />
          <div>
            <b>Atención y objetos olvidados (SEDUVOT / Movilidad Zacatecas):</b>{' '}
            <span className="inline-flex items-center gap-1 font-mono-num font-semibold">
              <Phone className="w-3 h-3" /> 492 491 5000
            </span>{' '}
            · Reporta incidencias en paraderos oficiales o verifica el tablero en vivo antes de salir.
          </div>
        </div>
      </div>
    </div>
  );
}
