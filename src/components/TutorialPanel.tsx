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
    <article className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl overflow-hidden bg-white dark:bg-[#0D1B26] flex flex-col">
      {/* Photo Showcase Frame */}
      <div className="relative aspect-[16/10] bg-[#00736B] overflow-hidden">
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
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span
            className="px-2 py-0.5 rounded-xl text-white text-[11px] font-extrabold font-mono-num shadow-sm border border-white/25"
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
              className="px-2 py-1 rounded-xl bg-black/75 hover:bg-black text-white border border-white/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {isPlaying ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {isPlaying ? 'Detener' : 'Escuchar'}
            </button>
          )}
        </div>
        <div className="absolute bottom-2.5 left-3 right-3 text-white">
          <h4 className="text-sm font-extrabold leading-tight">{unit.title}</h4>
          <p className="text-[11px] text-white/90 mt-0.5">{unit.routeCodesHint}</p>
        </div>
      </div>

      {/* Recognition cues & route action */}
      <div className="p-3.5 space-y-2.5 text-xs flex-1 flex flex-col justify-between">
        <div className="space-y-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              Cómo reconocerlo en la parada:
            </div>
            <ul className="space-y-1 text-[#0B1F2E] dark:text-zinc-100">
              {unit.visualCues.map((cue, idx) => (
                <li key={idx} className="flex items-start gap-1.5 leading-snug">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0 mt-1.5"
                    style={{ backgroundColor: unit.colorHex }}
                  />
                  <span>{cue}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-1 border-t border-[#EDF2F2] dark:border-[#1E3240]">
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
              className="w-full mt-1 py-1.5 px-3 rounded-xl text-white border border-black/15 dark:border-zinc-500 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95 transition-opacity"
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
    <div className="space-y-4">
      {/* Visual Tutorial Header */}
      <div className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-extrabold text-[#0B1F2E] dark:text-white">
              Guía Visual PlataBús: Camiones, Rutas y Uso
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Aprende a distinguir los <b>4 tipos de unidades reales</b> por su color y clave, sigue el trazado animado y ubica las 2 terminales oficiales.
            </p>
          </div>
          {onSpeakText && (
            <button
              type="button"
              onClick={() =>
                isPlaying ? onStopSpeaking?.() : onSpeakText(TUTORIAL_SPEECH, 'tutorial-guide')
              }
              aria-label={isPlaying ? 'Detener audio del tutorial' : 'Escuchar guía por voz'}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                isPlaying
                  ? 'bg-[#00736B] text-white border-[#00736B] dark:border-teal-400'
                  : 'bg-[#EDF2F2] dark:bg-[#10202D] text-[#0B1F2E] dark:text-white border-[#DCE6E6] dark:border-[#243B4B] hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
              }`}
            >
              {isPlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {isPlaying ? 'Detener audio' : 'Escuchar guía'}
            </button>
          )}
        </div>

        {/* Section filter bar */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#EDF2F2] dark:border-[#1E3240]">
          {(
            [
              ['todo', 'Todo el tutorial'],
              ['camiones', 'Tipos de camiones (4)'],
              ['mapa', 'Mapa y transbordos'],
              ['consejos', 'Reglas y dudas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSectionFilter(id)}
              className={`px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                sectionFilter === id
                  ? 'bg-[#00736B] text-white'
                  : 'bg-[#EDF2F2] dark:bg-[#10202D] text-slate-700 dark:text-slate-200 hover:bg-[#DCE6E6] dark:hover:bg-[#172C3D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. REAL BUS PHOTOS & HOW TO RECOGNIZE EACH BUS */}
      {showCamiones && (
        <section
          aria-label="Cómo reconocer cada camión PlataBús"
          className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3"
        >
          <div>
            <h3 className="text-sm font-extrabold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <Bus className="w-4 h-4 text-[#DB2777]" />
              1. ¿Cómo reconocer cada camión?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Cada color y tamaño indica qué recorrido hace. Revisa las fotos reales antes de subir:
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3">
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
        <div className="space-y-4">
          <section className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#16A34A]" />
              2. ¿Qué significa cada símbolo en el mapa?
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0D9488] via-[#9333EA] to-[#DB2777] text-white font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                  AL
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Líneas y puntos de colores</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Cada Alimentadora/Auxiliar (AL01–AL25) tiene su propio color en el mapa, separado de las suburbanas punteadas.
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#16A34A] text-white font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                  TR
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Línea verde animada</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Rutas Troncales por Boulevard y Calzada Siglo XXI.
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#111827] border border-[#DCE6E6] dark:border-zinc-400 text-white font-extrabold flex items-center justify-center shrink-0 text-[10px]">
                  SU1
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Línea negra (Aeropuerto)</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    SU01: Terminal Zacatecas ↔ Parque Industrial ↔ Aeropuerto.
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="px-1.5 h-7 rounded-full bg-[#2563EB] text-white font-extrabold flex items-center justify-center shrink-0 text-[9px]">
                  TRAN01
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Línea azul (Suburbana)</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    TRAN01: Rotonda de Trancoso ↔ 11ª Zona Militar ↔ Telégrafos.
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="px-1.5 h-7 rounded-full bg-[#EA580C] text-white font-extrabold flex items-center justify-center shrink-0 text-[9px]">
                  TACO01
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Línea naranja (Suburbana)</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    TACO01: El Bordo / Tacoaleche ↔ Zóquite ↔ Santa Mónica ↔ Telégrafos.
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-[#00736B] text-white font-extrabold flex items-center justify-center shrink-0 text-xs">
                  T
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Terminales Oficiales</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Hospital General (Zacatecas) y Calzada Siglo XXI (Guadalupe).
                  </div>
                </div>
              </div>

              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2.5 sm:col-span-2">
                <span className="w-7 h-7 rounded-full bg-amber-600 text-white font-extrabold flex items-center justify-center shrink-0">
                  <Navigation className="w-3.5 h-3.5" />
                </span>
                <div>
                  <div className="font-bold text-[#0B1F2E] dark:text-white">Flechas y líneas punteadas</div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Las flechas muestran solo el tramo en camión y su sentido; al bajar para caminar, las flechas se cortan y verás líneas punteadas ámbar sin flechas.
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <Repeat className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              3. Tu viaje paso a paso (con o sin transbordo)
            </h3>

            <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
              <div className="bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#DB2777] text-white font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <b>Sube cerca de tu colonia:</b> Busca tu colonia en la pestaña <i>Colonias</i> o selecciona una Alimentadora (AL01–AL25) arriba del mapa para ver sus calles y paradas de su color.
                </div>
              </div>
              <div className="bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#16A34A] text-white font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <b>Cambia al camión Verde (si necesitas ir más lejos):</b> Baja en una parada oficial (por ejemplo Plaza Bicentenario, Tres Cruces, González Ortega o cualquiera de las 2 Terminales T) y aborda TR1 o TR2.
                </div>
              </div>
              <div className="bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <b>Camina siguiendo calles reales:</b> El planeador te muestra calle por calle cuánto caminar desde la parada hasta tu destino final.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onGoToPlanner}
                className="px-3 py-1.5 rounded-xl bg-[#00736B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Calcular mi viaje <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onGoToColonias}
                className="px-3 py-1.5 rounded-xl border border-[#DCE6E6] dark:border-[#243B4B] bg-white dark:bg-[#10202D] text-[#0B1F2E] dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                Buscar mi Colonia <Map className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 4. PRACTICAL TIPS, ACCESSIBILITY & INTERACTIVE FAQ */}
      {showConsejos && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-2.5 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              4. Consejos útiles y accesibilidad
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700 dark:text-slate-200">
              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2">
                <Bike className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                <div>
                  <b>Bicicleta a bordo:</b> Los camiones verdes (TR1/TR2) traen rack frontal abatible para llevar tu bici sin costo.
                </div>
              </div>
              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2">
                <Accessibility className="w-4 h-4 text-[#DB2777] shrink-0 mt-0.5" />
                <div>
                  <b>Acceso universal:</b> Activa el filtro &ldquo;Accesibles&rdquo; en el mapa para ver paraderos con rampa.
                </div>
              </div>
              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2">
                <Volume2 className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" />
                <div>
                  <b>Modo Voz sin leer:</b> Toca &ldquo;Voz&rdquo; arriba y la app leerá rutas, avisos y calles en voz alta.
                </div>
              </div>
              <div className="border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2">
                <Contrast className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5" />
                <div>
                  <b>Contraste Blanco / Negro:</b> Cambia entre pantalla clara o negra para leer cómodo de día o de noche.
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-2.5 text-xs">
            <h3 className="text-sm font-extrabold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              5. Preguntas frecuentes
            </h3>
            <div className="divide-y divide-[#E2EAEA] dark:divide-[#1E3240] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl overflow-hidden">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="bg-white dark:bg-[#0D1B26]">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      aria-expanded={isOpen}
                      className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 font-bold text-[#0B1F2E] dark:text-white hover:bg-[#F4F7F7] dark:hover:bg-[#132635] cursor-pointer"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-slate-500" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-white dark:bg-[#0D1B26] border border-[#E2EAEA] dark:border-[#1E3240] rounded-2xl shadow-sm p-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
            <h3 className="text-sm font-bold text-[#0B1F2E] dark:text-white flex items-center gap-1.5">
              <TicketCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Servicio gratuito y atención ciudadana
            </h3>
            <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 rounded-xl p-3 space-y-1">
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                Acceso gratuito en toda la red ($0.00 MXN)
              </div>
              <div className="text-emerald-900 dark:text-emerald-300">
                Actualmente el servicio PlataBús es <b>completamente gratuito</b> en sus 30 rutas Troncales, Alimentadoras, Auxiliares y Suburbanas (SU01 Aeropuerto, TRAN01 Trancoso y TACO01 Tacoaleche), incluyendo transbordos entre líneas.
              </div>
            </div>
            <div className="bg-[#F4F7F7] dark:bg-[#10202D] border border-[#E2EAEA] dark:border-[#1E3240] rounded-xl p-2.5 flex items-start gap-2">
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
