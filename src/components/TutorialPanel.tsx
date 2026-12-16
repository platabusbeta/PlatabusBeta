import {
  ArrowRight,
  Bus,
  CheckCircle2,
  Map,
  Phone,
  Repeat,
  ShieldCheck,
  TicketCheck,
} from 'lucide-react';

interface TutorialPanelProps {
  onGoToPlanner: () => void;
  onGoToColonias: () => void;
}

export function TutorialPanel({ onGoToPlanner, onGoToColonias }: TutorialPanelProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
        <h2 className="text-base font-bold text-slate-900">
          Tutorial: ¿Cómo funciona el sistema PlataBús Line?
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          PlataBús organiza el transporte público de Zacatecas y Guadalupe mediante un modelo integrado de <b>2 tipos de rutas</b> (Troncales Verdes y Alimentadoras/Auxiliares Rosas) conectadas en <b>2 Terminales Oficiales</b>.
        </p>
      </div>

      {/* 1. Los 2 tipos de rutas y Terminales */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          1. Identifica las rutas y terminales por su símbolo
        </h3>

        <div className="space-y-2.5">
          {/* Alimentadora / Auxiliar */}
          <div className="border border-slate-200 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#DB2777] text-white flex items-center justify-center shrink-0 font-bold text-xs">
              AL
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                Alimentadoras y Auxiliares — Color Rosa
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Entran a las <b>colonias, barrios y fraccionamientos</b> (Auxiliares AL01–AL02 y Alimentadoras AL03–AL20: Colinas del Padre, Villas del Padre, El Orito, Bracho, Sauceda, San Ramón, La Zacatecana, Ciudad Administrativa, etc.). En el mapa verás sus <b>puntos rosa de parada</b>.
              </p>
            </div>
          </div>

          {/* Troncal */}
          <div className="border border-slate-200 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0 font-bold text-xs">
              TR
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900">
                Rutas Troncales — Color Verde
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Circulan <b>sobre el eje del Boulevard</b> (TR1 Zacatecas–Guadalupe y TR2 Guadalupe–Cieneguillas). Son las de mayor frecuencia (cada 8–12 min) y conectan los puntos principales de la zona metropolitana.
              </p>
            </div>
          </div>

          {/* Terminales */}
          <div className="border border-slate-200 rounded-lg p-3 flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 font-extrabold text-sm">
              T
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900">
                Terminales Oficiales — Símbolo T
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                <b>Poniente:</b> Terminal Zacatecas (junto al Hospital General &ldquo;Luz González Cosío&rdquo;).{' '}
                <b>Oriente:</b> Terminal Guadalupe en Avenida (Vialidad) Siglo XXI, C.P. 98615.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cómo hacer un viaje con transbordo */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Repeat className="w-4 h-4 text-slate-700" />
          2. ¿Cómo funciona un viaje con transbordo?
        </h3>
        <div className="grid grid-cols-1 gap-2 text-xs text-slate-700">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#DB2777] text-white font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <div>
              <b>Sales de tu colonia:</b> Tomas una <b>Alimentadora o Auxiliar Rosa</b> en cualquiera de sus puntos rosa de parada.
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-center gap-2.5">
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
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Map className="w-4 h-4 text-slate-700" />
          3. Cómo usar esta herramienta paso a paso
        </h3>
        <ul className="space-y-2 text-xs text-slate-700">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <b>Planeador:</b> Escribe el nombre de tu colonia, terminal o parada en Origen y Destino (o usa <i>Mi ubicación GPS</i>) y presiona <i>Calcular mejor ruta</i>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <b>Colonias:</b> Busca tu colonia para descubrir exactamente qué rutas pasan cerca de ti y cada cuántos minutos circulan.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <b>Avisos y Buzón de Sugerencias:</b> Revisa el tablero principal de avisos antes de salir y usa el <i>Buzón de Sugerencias</i> si quieres proponer mejoras a la página.
            </span>
          </li>
        </ul>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={onGoToPlanner}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Ir al Planeador <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onGoToColonias}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            Buscar mi Colonia <Bus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4. Servicio Gratuito y Atención */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs text-slate-700">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <TicketCheck className="w-4 h-4 text-emerald-700" />
          4. Servicio gratuito y atención ciudadana
        </h3>
        <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg p-3 space-y-1">
          <div className="font-bold text-emerald-900">Acceso gratuito en toda la red ($0.00 MXN)</div>
          <div className="text-emerald-900">
            Actualmente el servicio PlataBús es <b>completamente gratuito</b> en todas sus 22 rutas Troncales, Alimentadoras y Auxiliares, incluyendo transbordos entre líneas.
          </div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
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
