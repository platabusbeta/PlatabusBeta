import { motion } from 'framer-motion';
import {
  Accessibility,
  ArrowRight,
  Bike,
  Bus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Contrast,
  Eye,
  HelpCircle,
  Map,
  Navigation,
  Phone,
  Repeat,
  ShieldCheck,
  TicketCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import {
  FLEET_UNIT_GUIDE,
  FleetUnitGuide,
  RouteFilterGroup,
} from '../utils/routeSelection';

interface TutorialPanelProps {
  onGoToPlanner: () => void;
  onGoToColonias: () => void;
  onExploreCategory?: (group: RouteFilterGroup, routeCode?: string) => void;
  onSpeakText?: (text: string, id: string) => void;
  onStopSpeaking?: () => void;
  speakingId?: string | null;
}

type TutorialSectionFilter = 'todo' | 'camiones' | 'mapa' | 'consejos';

const TUTORIAL_SPEECH =
  'Tutorial completo de PlataBús Line. En la ciudad circulan cuatro tipos de camiones fáciles de reconocer por su color. ' +
  'Primero: el camión verde turquesa con portabicicletas al frente es la ruta Troncal, circula por el Boulevard y Calzada Siglo veintiuno entre Terminal Zacatecas y Terminal Guadalupe. ' +
  'Segundo: el camión rosa eléctrico es la ruta Alimentadora o Auxiliar, entra a las colonias y tiene paradas marcadas en color rosa. ' +
  'Tercero: el camión negro chiquito con clave C H es exclusivo del Centro Histórico para calles angostas. ' +
  'Cuarto: el camión negro grande con franja dorada e ícono de avión es la ruta S U cero uno al Parque Industrial y Aeropuerto, marcada con trazado color negro en el mapa. ' +
  'Para usar la app sin leer, activa el botón Modo Voz arriba y presiona Escuchar en cualquier tarjeta.';

const FAQ_ITEMS: { id: string; q: string; a: string }[] = [
  {
    id: 'faq-costo',
    q: '¿Cuánto cuesta el pasaje y el transbordo entre rutas?',
    a: 'Actualmente el servicio PlataBús opera de manera gratuita ($0.00 MXN) en las 30 rutas Troncales, Alimentadoras, Auxiliares y Suburbanas (SU01 Aeropuerto, TRAN01 Trancoso y TACO01 Tacoaleche). Puedes bajar de una alimentadora rosa y subir a la troncal verde o enlace suburbano sin pagar doble.',
  },
  {
    id: 'faq-alimentadora',
    q: '¿Cómo sé exactamente por qué calles y colonias pasa mi alimentadora?',
    a: 'En la barra superior del mapa toca "Alimentadoras (25)" y presiona el botón de la ruta que quieras revisar (por ejemplo AL05, AL11 o AL16). El mapa enfocará únicamente ese recorrido con flechas de sentido y paradas numeradas.',
  },
  {
    id: 'faq-bici',
    q: '¿Puedo subir mi bicicleta o viajar en silla de ruedas?',
    a: 'Sí. Los camiones Troncales color verde cuentan con portabicicletas metálico en la parte delantera. Además, las unidades y paraderos oficiales están equipados para acceso universal; en el mapa puedes activar el filtro "Accesibles".',
  },
  {
    id: 'faq-voz',
    q: '¿Cómo uso la página si viajo con alguien que no puede leer o bajo sol fuerte?',
    a: 'Activa el botón "Voz" arriba a la derecha para escuchar indicaciones paso a paso y calles de caminata. Para ver mejor de día o de noche, presiona "Blanco / Negro" para alternar el alto contraste.',
  },
];

function FleetPhotoCard({
  unit,
  onExploreCategory,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: {
  unit: FleetUnitGuide;
  onExploreCategory?: (group: RouteFilterGroup, routeCode?: string) => void;
  onSpeakText?: (text: string, id: string) => void;
  onStopSpeaking?: () => void;
  speakingId?: string | null;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const speechId = `fleet-${unit.id}`;
  const isPlaying = speakingId === speechId;
  const speechPayload = `${unit.title}. ${unit.visualCues.join(' ')} ${unit.serviceScope} ${unit.routeCodesHint}`;

  return (
    <article className="border border-slate-200/80 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 flex flex-col shadow-sm hover:shadow-lg transition-all duration-200">
      {/* Photo Showcase Frame */}
      <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={unit.imageUrl}
            alt={unit.imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-2 text-white p-4"
            style={{ backgroundColor: unit.colorHex }}
          >
            <Bus className="w-10 h-10 opacity-90" />
            <span className="text-xs font-bold text-center">{unit.title}</span>
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
        />
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span
            className="px-2.5 py-0.5 rounded-full text-white text-[11px] font-bold font-mono-num shadow-sm border border-white/20"
            style={{ backgroundColor: unit.colorHex }}
          >
            {unit.badge}
          </span>
          {onSpeakText && (
            <button
              type="button"
              onClick={() =>
                isPlaying ? onStopSpeaking?.() : onSpeakText(speechPayload, speechId)
              }
              aria-label={isPlaying ? `Detener audio de ${unit.title}` : `Escuchar cómo reconocer ${unit.title}`}
              className="px-2.5 py-1 rounded-full bg-black/70 hover:bg-black backdrop-blur-md text-white border border-white/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              {isPlaying ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {isPlaying ? 'Detener' : 'Escuchar'}
            </button>
          )}
        </div>
        <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
          <h4 className="text-sm font-bold tracking-tight leading-tight">{unit.title}</h4>
          <p className="text-[11px] text-white/85 mt-0.5">{unit.routeCodesHint}</p>
        </div>
      </div>

      {/* Recognition cues & route action */}
      <div className="p-4 space-y-3 text-xs flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Cómo reconocerlo en la parada:
            </div>
            <ul className="space-y-1 text-slate-800 dark:text-slate-100">
              {unit.visualCues.map((cue, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-snug">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-1.5"
                    style={{ backgroundColor: unit.colorHex }}
                  />
                  <span>{cue}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
            {unit.serviceScope}
          </p>
        </div>

        {(unit.id === 'troncal' ||
          unit.id === 'alimentadora' ||
          unit.id === 'aeropuerto' ||
          unit.id === 'trancoso' ||
          unit.id === 'tacoaleche') &&
          onExploreCategory && (
            <button
              type="button"
              onClick={() =>
                onExploreCategory(
                  unit.id === 'troncal'
                    ? 'troncal'
                    : unit.id === 'aeropuerto'
                      ? 'aeropuerto'
                      : unit.id === 'trancoso' || unit.id === 'tacoaleche'
                        ? 'suburbana'
                        : 'alimentadora',
                  unit.id === 'troncal'
                    ? 'TR1'
                    : unit.id === 'aeropuerto'
                      ? 'SU01'
                      : unit.id === 'trancoso'
                        ? 'TRAN01'
                        : unit.id === 'tacoaleche'
                          ? 'TACO01'
                          : 'AL11'
                )
              }
              className="btn-3d w-full mt-1 h-10 px-3 rounded-2xl text-white text-xs font-extrabold border-b-4 border-black/30 inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
              style={{ backgroundColor: unit.colorHex }}
            >
              <Eye className="w-3.5 h-3.5" />
              {unit.id === 'troncal'
                ? 'Ver Troncales (TR1 · TR2) en mapa'
                : unit.id === 'aeropuerto'
                  ? 'Ver Ruta Aeropuerto (SU01)'
                  : unit.id === 'trancoso'
                    ? 'Ver Trancoso (TRAN01) en mapa'
                    : unit.id === 'tacoaleche'
                      ? 'Ver Tacoaleche (TACO01) en mapa'
                      : 'Ver Alimentadoras (AL01–AL25) en mapa'}
            </button>
          )}
      </div>
    </article>
  );
}

export function TutorialPanel({
  onGoToPlanner,
  onGoToColonias,
  onExploreCategory,
  onSpeakText,
  onStopSpeaking,
  speakingId,
}: TutorialPanelProps) {
  const [sectionFilter, setSectionFilter] = useState<TutorialSectionFilter>('todo');
  const [openFaqId, setOpenFaqId] = useState<string>('faq-costo');
  const isPlaying = speakingId === 'tutorial-guide';

  const showCamiones = sectionFilter === 'todo' || sectionFilter === 'camiones';
  const showMapa = sectionFilter === 'todo' || sectionFilter === 'mapa';
  const showConsejos = sectionFilter === 'todo' || sectionFilter === 'consejos';

  return (
    <div className="space-y-5">
      {/* Vibrant Visual Tutorial Header */}
      <div className="surface-card rounded-[2rem] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
              Guía Visual PlataBús: Camiones, Rutas y Uso
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 leading-relaxed">
              Aprende a distinguir los <b className="text-slate-900 dark:text-white">4 tipos de unidades reales</b> por su color y clave, sigue el trazado animado y ubica las 2 terminales oficiales.
            </p>
          </div>
          {onSpeakText && (
            <button
              type="button"
              onClick={() =>
                isPlaying ? onStopSpeaking?.() : onSpeakText(TUTORIAL_SPEECH, 'tutorial-guide')
              }
              aria-label={isPlaying ? 'Detener audio del tutorial' : 'Escuchar guía por voz'}
              className={`btn-3d h-10 px-4 rounded-full border-2 border-b-[3px] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                isPlaying
                  ? 'bg-[#EC4899] text-white border-pink-700 border-b-pink-900 shadow-sm'
                  : 'bg-fuchsia-50 dark:bg-slate-800 text-fuchsia-800 dark:text-fuchsia-200 border-fuchsia-200 border-b-fuchsia-400 dark:border-slate-600'
              }`}
            >
              {isPlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {isPlaying ? 'Detener audio' : 'Escuchar guía'}
            </button>
          )}
        </div>

        {/* Animated Section Filter Capsule */}
        <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap gap-1 bg-slate-100 dark:bg-slate-800/90 border-2 border-slate-900/10 dark:border-slate-700 p-1 rounded-2xl sm:rounded-full w-full sm:w-auto">
          {(
            [
              ['todo', 'Todo el tutorial', 'Todo'],
              ['camiones', 'Tipos de camiones (4)', 'Camiones (4)'],
              ['mapa', 'Mapa y transbordos', 'Mapa y rutas'],
              ['consejos', 'Reglas y dudas', 'Reglas y dudas'],
            ] as const
          ).map(([id, label, mobileLabel]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSectionFilter(id)}
              className={`relative px-2.5 sm:px-4 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap flex items-center justify-center text-center transition-colors ${
                sectionFilter === id
                  ? 'text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {sectionFilter === id && (
                <motion.span
                  layoutId="tutorialFilter"
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className="absolute inset-0 rounded-xl sm:rounded-full bg-gradient-to-r from-[#2563EB] to-sky-500 border-b-2 border-blue-900 shadow-sm"
                />
              )}
              <span className="relative z-10 sm:hidden">{mobileLabel}</span>
              <span className="relative z-10 hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. REAL BUS PHOTOS & HOW TO RECOGNIZE EACH BUS */}
      {showCamiones && (
        <section
          aria-label="Cómo reconocer cada camión PlataBús"
          className="surface-card rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <Bus className="w-4 h-4 text-[#DB2777]" />
              1. ¿Cómo reconocer cada camión?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cada color y tamaño indica qué recorrido hace. Revisa las fotos reales antes de subir:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FLEET_UNIT_GUIDE.map((unit) => (
              <FleetPhotoCard
                key={unit.id}
                unit={unit}
                onExploreCategory={onExploreCategory}
                onSpeakText={onSpeakText}
                onStopSpeaking={onStopSpeaking}
                speakingId={speakingId}
              />
            ))}
          </div>
        </section>
      )}

      {/* 2. TERMINALS, SYMBOLS & ANIMATED MAP TRACE GUIDE */}
      {showMapa && (
        <div className="space-y-5">
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-emerald-600" />
              2. ¿Qué significa cada símbolo en el mapa?
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0D9488] via-[#9333EA] to-[#DB2777] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                  AL
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Líneas y puntos de colores</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Cada Alimentadora/Auxiliar (AL01–AL25) tiene su propio color en el mapa, separado de las suburbanas punteadas.
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#16A34A] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                  TR
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Línea verde animada</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Rutas Troncales por Boulevard y Calzada Siglo XXI.
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#111827] border border-slate-300 dark:border-slate-500 text-white font-bold flex items-center justify-center shrink-0 text-[10px]">
                  SU1
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Línea negra (Aeropuerto)</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    SU01: Terminal Zacatecas ↔ Parque Industrial ↔ Aeropuerto.
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="px-2 h-7 rounded-full bg-[#2563EB] text-white font-bold flex items-center justify-center shrink-0 text-[9px]">
                  TRAN01
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Línea azul (Suburbana)</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    TRAN01: Rotonda de Trancoso ↔ 11ª Zona Militar ↔ Telégrafos.
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="px-2 h-7 rounded-full bg-[#EA580C] text-white font-bold flex items-center justify-center shrink-0 text-[9px]">
                  TACO01
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Línea naranja (Suburbana)</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    TACO01: El Bordo / Tacoaleche ↔ Zóquite ↔ Santa Mónica ↔ Telégrafos.
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 text-xs">
                  T
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Terminales Oficiales</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Hospital General (Zacatecas) y Calzada Siglo XXI (Guadalupe).
                  </div>
                </div>
              </div>

              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5 sm:col-span-2">
                <span className="w-7 h-7 rounded-full bg-amber-600 text-white font-bold flex items-center justify-center shrink-0">
                  <Navigation className="w-3.5 h-3.5" />
                </span>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Flechas y líneas punteadas</div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Las flechas muestran solo el tramo en camión y su sentido; al bajar para caminar, las flechas se cortan y verás líneas punteadas ámbar sin flechas.
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <Repeat className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              3. Tu viaje paso a paso (con o sin transbordo)
            </h3>

            <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
              <div className="bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3.5 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#DB2777] text-white font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <b>Sube cerca de tu colonia:</b> Busca tu colonia en la pestaña <i>Colonias</i> o selecciona una Alimentadora (AL01–AL25) arriba del mapa para ver sus calles y paradas de su color.
                </div>
              </div>
              <div className="bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3.5 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <b>Cambia al camión Verde (si necesitas ir más lejos):</b> Baja en una parada oficial (por ejemplo Plaza Bicentenario, Tres Cruces, González Ortega o cualquiera de las 2 Terminales T) y aborda TR1 o TR2.
                </div>
              </div>
              <div className="bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3.5 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <b>Camina siguiendo calles reales:</b> El planeador te muestra calle por calle cuánto caminar desde la parada hasta tu destino final.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={onGoToPlanner}
                className="btn-3d h-11 px-5 rounded-full bg-gradient-to-r from-[#00B894] to-[#00CEC9] border-b-4 border-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/25"
              >
                Calcular mi viaje <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onGoToColonias}
                className="btn-3d h-11 px-5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-b-4 border-slate-700 dark:border-slate-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                Buscar mi Colonia <Map className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 4. PRACTICAL TIPS, ACCESSIBILITY & INTERACTIVE FAQ */}
      {showConsejos && (
        <div className="space-y-5">
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              4. Consejos útiles y accesibilidad
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700 dark:text-slate-200">
              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <Bike className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                <div>
                  <b>Bicicleta a bordo:</b> Los camiones verdes (TR1/TR2) traen rack frontal abatible para llevar tu bici sin costo.
                </div>
              </div>
              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <Accessibility className="w-4 h-4 text-[#DB2777] shrink-0 mt-0.5" />
                <div>
                  <b>Acceso universal:</b> Activa el filtro &ldquo;Accesibles&rdquo; en el mapa para ver paraderos con rampa.
                </div>
              </div>
              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <Volume2 className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" />
                <div>
                  <b>Modo Voz sin leer:</b> Toca &ldquo;Voz&rdquo; arriba y la app leerá rutas, avisos y calles en voz alta.
                </div>
              </div>
              <div className="border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-3 flex items-start gap-2.5">
                <Contrast className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" />
                <div>
                  <b>Contraste Blanco / Negro:</b> Cambia entre pantalla clara o negra para leer cómodo de día o de noche.
                </div>
              </div>
            </div>
          </section>

          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              5. Preguntas frecuentes
            </h3>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl overflow-hidden">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="bg-white/80 dark:bg-slate-900/60">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      aria-expanded={isOpen}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-3.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-3 text-xs text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <TicketCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Servicio gratuito y atención ciudadana
            </h3>
            <div className="border border-emerald-200/80 dark:border-emerald-800 bg-gradient-to-br from-emerald-50/90 to-teal-50/70 dark:from-emerald-950/50 dark:to-teal-950/40 rounded-2xl p-4 space-y-1">
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Acceso gratuito en toda la red ($0.00 MXN)
              </div>
              <div className="text-emerald-800 dark:text-emerald-300 leading-relaxed">
                Actualmente el servicio PlataBús es <b>completamente gratuito</b> en sus 30 rutas Troncales, Alimentadoras, Auxiliares y Suburbanas (SU01 Aeropuerto, TRAN01 Trancoso y TACO01 Tacoaleche), incluyendo transbordos entre líneas.
              </div>
            </div>
            <div className="bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3.5 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
              <div>
                <b>Atención y objetos olvidados (SEDUVOT / Movilidad Zacatecas):</b>{' '}
                <span className="inline-flex items-center gap-1 font-mono-num font-semibold">
                  <Phone className="w-3 h-3" /> 492 491 5000
                </span>{' '}
                · Reporta incidencias en paraderos oficiales o verifica el tablero de avisos arriba antes de salir.
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
